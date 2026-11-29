/** Report centre (FR-8.3): listing IDs, lookup by ID, screenshot evidence, admin-only access. */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { anon, as, createTestDb, errorOf, superuser, user, type TestDb } from "./harness";
import { L, U } from "./fixtures";

let db: TestDb;
before(async () => {
  db = await createTestDb();
});
after(async () => {
  await db.close();
});

const refOf = async (id: string) =>
  as(db, superuser, async (tx) => (await tx.query<{ ref_code: string }>("select ref_code from public.listings where id = $1", [id])).rows[0].ref_code);

describe("listing IDs", () => {
  it("every listing has a unique, readable ID", async () => {
    const rows = await as(db, superuser, async (tx) => (await tx.query<{ ref_code: string }>("select ref_code from public.listings")).rows);
    assert.ok(rows.length > 5);
    for (const r of rows) assert.match(r.ref_code, /^WL-[2-9A-HJKMNP-Z]{6}$/);
    assert.equal(new Set(rows.map((r) => r.ref_code)).size, rows.length);
  });

  it("a new listing gets one automatically and it can never change", async () => {
    const before = await refOf(L.lunchBuffet);
    await as(db, user(U.shapla), async (tx) => {
      await tx.query("update public.listings set ref_code = 'WL-AAAAAA', title = 'Renamed' where id = $1", [L.lunchBuffet]);
      const after = (await tx.query<{ ref_code: string; title: string }>("select ref_code, title from public.listings where id = $1", [L.lunchBuffet])).rows[0];
      assert.equal(after.ref_code, before);
      assert.equal(after.title, "Renamed");
    });
  });

  it("is shown on the public read model", async () => {
    const ref = await refOf(L.lunchBuffet);
    const row = await as(db, anon, async (tx) => (await tx.query<{ ref_code: string }>("select ref_code from public.listings_public where id = $1", [L.lunchBuffet])).rows[0]);
    assert.equal(row.ref_code, ref);
  });
});

describe("lookup_listing_ref()", () => {
  it("finds a public listing from loosely typed input", async () => {
    const ref = await refOf(L.lunchBuffet);
    const typed = ref.toLowerCase().replace("-", " ");
    const rows = await as(db, user(U.sobuj), async (tx) => (await tx.query<{ id: string; ref_code: string }>("select * from public.lookup_listing_ref($1)", [typed])).rows);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, L.lunchBuffet);
    assert.equal(rows[0].ref_code, ref);
  });

  it("finds a finished exchange's listing for the taker, but not for strangers", async () => {
    const ref = await refOf(L.iftarSurplus); // collected; Annadan was the taker
    const forTaker = await as(db, user(U.annadan), async (tx) => (await tx.query("select * from public.lookup_listing_ref($1)", [ref])).rows);
    assert.equal(forTaker.length, 1);
    const forStranger = await as(db, user(U.sobuj), async (tx) => (await tx.query("select * from public.lookup_listing_ref($1)", [ref])).rows);
    assert.equal(forStranger.length, 0);
  });

  it("hides other people's drafts and refuses anonymous callers", async () => {
    const ref = await refOf(L.dairyDraft);
    const rows = await as(db, user(U.shapla), async (tx) => (await tx.query("select * from public.lookup_listing_ref($1)", [ref])).rows);
    assert.equal(rows.length, 0);
    const msg = await as(db, anon, (tx) => errorOf(tx.query("select * from public.lookup_listing_ref($1)", [ref])));
    assert.match(msg, /permission denied/);
  });
});

describe("reports with evidence", () => {
  it("stores screenshots and the listing ID; the reporter and admins can read it", async () => {
    const ref = await refOf(L.lunchBuffet);
    await as(db, user(U.sobuj), async (tx) => {
      const row = (
        await tx.query<{ id: string; listing_ref: string; evidence_paths: string[] }>(
          "insert into public.reports (reporter_id, target_type, target_id, reason, detail, evidence_paths) values ($1, 'listing', $2, 'unsafe_food', 'Smelled off', $3) returning id, listing_ref, evidence_paths",
          [U.sobuj, L.lunchBuffet, [`${U.sobuj}/a.webp`, `${U.sobuj}/b.webp`]],
        )
      ).rows[0];
      assert.equal(row.listing_ref, ref);
      assert.equal(row.evidence_paths.length, 2);
    });
  });

  it("rejects screenshots from someone else's folder, and more than three", async () => {
    const foreign = await as(db, user(U.sobuj), (tx) =>
      errorOf(
        tx.query("insert into public.reports (reporter_id, target_type, target_id, reason, evidence_paths) values ($1, 'listing', $2, 'spam', $3)", [
          U.sobuj,
          L.lunchBuffet,
          [`${U.shapla}/x.webp`],
        ]),
      ),
    );
    assert.match(foreign, /WL:bad_evidence/);
    const many = await as(db, user(U.sobuj), (tx) =>
      errorOf(
        tx.query("insert into public.reports (reporter_id, target_type, target_id, reason, evidence_paths) values ($1, 'listing', $2, 'spam', $3)", [
          U.sobuj,
          L.lunchBuffet,
          [1, 2, 3, 4].map((n) => `${U.sobuj}/${n}.webp`),
        ]),
      ),
    );
    assert.match(many, /reports_evidence_max/);
  });

  it("admins can close a report but not rewrite its evidence", async () => {
    await as(db, superuser, async (tx) => {
      const id = (
        await tx.query<{ id: string }>(
          "insert into public.reports (reporter_id, target_type, target_id, reason, detail, evidence_paths) values ($1, 'listing', $2, 'misleading', 'Wrong weight', $3) returning id",
          [U.sobuj, L.lunchBuffet, [`${U.sobuj}/c.webp`]],
        )
      ).rows[0].id;
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U.admin, role: "authenticated" })]);
      await tx.query("set local role authenticated");
      await tx.query("update public.reports set status = 'actioned', handled_at = now(), handled_by = $2, detail = 'edited', evidence_paths = '{}' where id = $1", [id, U.admin]);
      const r = (await tx.query<{ status: string; detail: string; evidence_paths: string[] }>("select status, detail, evidence_paths from public.reports where id = $1", [id])).rows[0];
      assert.equal(r.status, "actioned");
      assert.equal(r.detail, "Wrong weight");
      assert.deepEqual(r.evidence_paths, [`${U.sobuj}/c.webp`]);
    });
  });

  it("evidence files are private to the reporter and admins", async () => {
    await as(db, superuser, async (tx) => {
      await tx.query("insert into storage.objects (bucket_id, name) values ('report-evidence', $1)", [`${U.sobuj}/proof.webp`]);
      const seen = async (who: string) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who, role: "authenticated" })]);
        await tx.query("set local role authenticated");
        const n = (await tx.query<{ n: number }>("select count(*)::int as n from storage.objects where bucket_id = 'report-evidence'")).rows[0].n;
        await tx.query("reset role");
        return n;
      };
      assert.equal(await seen(U.sobuj), 1, "reporter");
      assert.equal(await seen(U.admin), 1, "admin");
      assert.equal(await seen(U.shapla), 0, "the reported provider");
    });
  });
});
