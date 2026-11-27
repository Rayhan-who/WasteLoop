/** Milestone 5: search_listings, my_location and interest matching (FR-4.1–4.4). */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Transaction } from "@electric-sql/pglite";
import { anon, as, createTestDb, errorOf, superuser, user, type TestDb } from "./harness";
import { U } from "./fixtures";

let db: TestDb;
before(async () => {
  db = await createTestDb();
});
after(async () => {
  await db.close();
});

type Row = { id: string; title: string; waste_type: string; offer_type: string; distance_km: number | null; total_count: string; provider_verified: boolean };

const MIRPUR = { lat: 23.8069, lng: 90.3687 };
const search = (tx: Transaction, args: Record<string, unknown> = {}) => {
  const names = Object.keys(args);
  const sql = `select * from public.search_listings(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")})`;
  return tx.query<Row>(sql, Object.values(args)).then((r) => r.rows);
};

/** Seeded listings are relative to the seed time; make a few live for these tests. */
async function liveListings(tx: Transaction) {
  await tx.query(`update public.listings set available_until = now() + interval '3 days'
                  where status = 'available' and available_until <= now()`);
}

describe("search_listings", () => {
  it("returns only public listings, with a total count", async () => {
    const rows = await as(db, user(U.sobuj), (tx) => search(tx));
    assert.ok(rows.length > 0);
    assert.equal(Number(rows[0].total_count), rows.length);
  });

  it("filters by stream and offer type", async () => {
    const rows = await as(db, user(U.sobuj), (tx) =>
      search(tx, { p_waste_types: "{organic_compostable}", p_offer_types: "{free}" }),
    );
    assert.ok(rows.length > 0);
    assert.ok(rows.every((r) => r.waste_type === "organic_compostable" && r.offer_type === "free"));
  });

  it("sorts by distance from the centre and reports distance in km", async () => {
    const rows = await as(db, superuser, async (tx) => {
      await liveListings(tx);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U.sobuj, role: "authenticated" })]);
      await tx.exec("set local role authenticated;");
      return search(tx, { p_lat: MIRPUR.lat, p_lng: MIRPUR.lng, p_sort: "nearest" });
    });
    const available = rows.filter((r) => r.distance_km !== null);
    assert.ok(available.length > 3);
    const distances = available.map((r) => r.distance_km as number);
    // Within the 'available' group, distances must be non-decreasing.
    assert.ok(distances.slice(0, 3).every((d, i, a) => i === 0 || d >= a[i - 1]));
    assert.ok(distances[0] < 2, `nearest should be in Mirpur, got ${distances[0]} km`);
  });

  it("limits results to the radius", async () => {
    const rows = await as(db, superuser, async (tx) => {
      await liveListings(tx);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U.sobuj, role: "authenticated" })]);
      await tx.exec("set local role authenticated;");
      return search(tx, { p_lat: MIRPUR.lat, p_lng: MIRPUR.lng, p_radius_km: 3 });
    });
    assert.ok(rows.length > 0);
    assert.ok(rows.every((r) => (r.distance_km ?? 0) <= 3.05));
  });

  it("measures distance from the coarse point, not the exact one", async () => {
    // Searching from the EXACT seeded point of a listing must not return 0 km for it.
    const row = await as(db, superuser, async (tx) => {
      await liveListings(tx);
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U.sobuj, role: "authenticated" })]);
      await tx.exec("set local role authenticated;");
      const rows = await search(tx, { p_lat: 23.75538, p_lng: 90.37412, p_sort: "nearest" });
      return rows.find((r) => r.id === "10000000-0000-4000-a000-000000000001");
    });
    assert.ok(row, "listing should be live");
    assert.ok((row.distance_km ?? 0) > 0, "distance must come from the snapped point");
  });

  it("verified-only hides unverified providers", async () => {
    const rows = await as(db, user(U.sobuj), (tx) => search(tx, { p_verified_only: true }));
    assert.ok(rows.every((r) => r.provider_verified));
  });

  it("anonymous callers cannot search (login-first)", async () => {
    const msg = await as(db, anon, (tx) => errorOf(tx.query("select * from public.search_listings()")));
    assert.match(msg, /permission denied/);
  });
});

describe("my_location", () => {
  it("returns the caller's own coarse point and area", async () => {
    const rows = await as(db, user(U.nirob), (tx) => tx.query<{ lat: number; label: string }>("select * from public.my_location()"));
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0].label, "Mirpur, Dhaka");
  });
});

describe("interested_users_for_listing (FR-4.3)", () => {
  it("matches active interests by stream, offer type and radius, never the provider", async () => {
    const users = await as(db, superuser, async (tx) => {
      // Annadan: edible food within 6 km of Mohammadpur, free or donation (seeded).
      // A new free edible-food listing in Dhanmondi (~2 km away) should match Annadan only.
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.listings (provider_id, title, waste_type, quantity_value, quantity_unit, offer_type,
           available_from, available_until, pickup_point, pickup_address_exact, pickup_area_label, status)
         values ($1, 'Match test', 'edible_food', 5, 'kg', 'free', now(), now() + interval '1 day',
           'SRID=4326;POINT(90.3740 23.7553)', 'House 1', 'Dhanmondi', 'available') returning id`,
        [U.shapla],
      );
      return (await tx.query<{ user_id: string }>("select user_id from public.interested_users_for_listing($1)", [rows[0].id])).rows.map(
        (r) => r.user_id,
      );
    });
    assert.deepEqual(users, [U.annadan]);
  });

  it("ignores paused interests", async () => {
    const users = await as(db, superuser, async (tx) => {
      await tx.query("update public.saved_interests set is_active = false where user_id = $1", [U.annadan]);
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.listings (provider_id, title, waste_type, quantity_value, quantity_unit, offer_type,
           available_from, available_until, pickup_point, pickup_address_exact, pickup_area_label, status)
         values ($1, 'Match test 2', 'edible_food', 5, 'kg', 'free', now(), now() + interval '1 day',
           'SRID=4326;POINT(90.3740 23.7553)', 'House 1', 'Dhanmondi', 'available') returning id`,
        [U.shapla],
      );
      return (await tx.query("select user_id from public.interested_users_for_listing($1)", [rows[0].id])).rows;
    });
    assert.deepEqual(users, []);
  });

  it("is not callable by clients", async () => {
    const msg = await as(db, user(U.sobuj), (tx) =>
      errorOf(tx.query("select * from public.interested_users_for_listing('10000000-0000-4000-a000-000000000001')")),
    );
    assert.match(msg, /permission denied/);
  });
});

describe("my_interests", () => {
  it("returns only the caller's interests, with lat/lng", async () => {
    const rows = await as(db, user(U.annadan), (tx) => tx.query<{ label: string; lat: number; lng: number }>("select * from public.my_interests()"));
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0].label, "Cooked food near the kitchen");
    assert.ok(Math.abs(rows.rows[0].lat - 23.7662) < 0.001);
  });
});
