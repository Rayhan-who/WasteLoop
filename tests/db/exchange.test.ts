/** Milestone 6: the exchange functions (FR-5.x, FR-6.1–6.3) end to end, plus their guards. */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Transaction } from "@electric-sql/pglite";
import { as, createTestDb, errorOf, superuser, user, type TestDb } from "./harness";
import { U } from "./fixtures";

let db: TestDb;
before(async () => {
  db = await createTestDb();
});
after(async () => {
  await db.close();
});

const PEELS = "10000000-0000-4000-a000-000000000002"; // Shapla · organic · free
const OIL = "10000000-0000-4000-a000-000000000003"; // Shapla · energy · for sale

/** Act as `uid` inside a superuser transaction (so one test can play several people). */
async function actAs(tx: Transaction, uid: string) {
  await tx.exec("reset role;");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
  await tx.exec("set local role authenticated;");
}

async function liveWindows(tx: Transaction) {
  await tx.query(`update public.listings set available_from = now() - interval '1 hour', available_until = now() + interval '3 days'
                  where id in ($1, $2)`, [PEELS, OIL]);
}

async function requestAndAccept(tx: Transaction, listing = PEELS) {
  await liveWindows(tx);
  await actAs(tx, U.sobuj);
  const { rows } = await tx.query<{ id: string }>("select public.exchange_create_request($1, 'Can collect tomorrow') as id", [listing]);
  await actAs(tx, U.shapla);
  await tx.query("select public.exchange_accept_request($1)", [rows[0].id]);
  return rows[0].id;
}

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

describe("happy path: request → accept → chat → schedule → handover", () => {
  it("runs end to end and records impact", async () => {
    const result = await as(db, superuser, async (tx) => {
      await liveWindows(tx);
      // Two takers ask for the same listing.
      await actAs(tx, U.sobuj);
      const r1 = (await tx.query<{ id: string }>("select public.exchange_create_request($1, 'For my compost') as id", [PEELS])).rows[0].id;
      await actAs(tx, U.annadan);
      const r2 = (await tx.query<{ id: string }>("select public.exchange_create_request($1, '') as id", [PEELS])).rows[0].id;

      // Provider accepts the first; the listing is reserved; the second requester is told.
      await actAs(tx, U.shapla);
      await tx.query("select public.exchange_accept_request($1)", [r1]);

      // Chat: two messages from the taker give the provider one unread notification.
      await actAs(tx, U.sobuj);
      await tx.query("select public.exchange_send_message($1, 'Hello!')", [r1]);
      await tx.query("select public.exchange_send_message($1, 'Is 10 am ok?')", [r1]);

      // Taker proposes a time; provider confirms it.
      await tx.query("select public.exchange_propose_pickup($1, $2)", [r1, inHours(20)]);
      await actAs(tx, U.shapla);
      await tx.query("select public.exchange_confirm_pickup($1)", [r1]);

      // Both confirm the handover.
      const first = (await tx.query<{ s: string }>("select public.exchange_confirm_handover($1) as s", [r1])).rows[0].s;
      await actAs(tx, U.sobuj);
      const second = (await tx.query<{ s: string }>("select public.exchange_confirm_handover($1) as s", [r1])).rows[0].s;

      await tx.exec("reset role;");
      const q = async <T,>(sql: string, p: unknown[] = []) => (await tx.query<T>(sql, p)).rows;
      return {
        first,
        second,
        listing: (await q<{ status: string }>("select status from public.listings where id = $1", [PEELS]))[0].status,
        r2: (await q<{ status: string }>("select status from public.requests where id = $1", [r2]))[0].status,
        pickup: (await q<{ status: string }>("select status from public.pickups where request_id = $1", [r1]))[0].status,
        impact: await q<{ role_side: string; quantity_kg: string }>(
          "select role_side, quantity_kg from public.impact_records where listing_id = $1 order by role_side",
          [PEELS],
        ),
        notes: (await q<{ user_id: string; type: string }>("select user_id, type from public.notifications where link_url like '/requests/%' and created_at > now() - interval '1 minute'")).map(
          (n) => `${n.user_id === U.shapla ? "shapla" : n.user_id === U.sobuj ? "sobuj" : "annadan"}:${n.type}`,
        ),
      };
    });

    assert.equal(result.first, "waiting");
    assert.equal(result.second, "completed");
    assert.equal(result.listing, "collected");
    assert.equal(result.r2, "pending", "the other request stays pending");
    assert.equal(result.pickup, "completed");
    assert.deepEqual(result.impact, [
      { role_side: "provider", quantity_kg: "25.00" },
      { role_side: "taker", quantity_kg: "25.00" },
    ]);
    for (const expected of [
      "shapla:request.new",
      "sobuj:request.accepted",
      "annadan:request.reserved_elsewhere",
      "shapla:message.new",
      "shapla:pickup.proposed",
      "sobuj:pickup.confirmed",
      "sobuj:handover.confirmed",
      "shapla:exchange.completed",
      "sobuj:exchange.completed",
    ]) {
      assert.ok(result.notes.includes(expected), `missing notification ${expected}`);
    }
    assert.equal(result.notes.filter((n) => n === "shapla:message.new").length, 1, "messages are collapsed into one unread notification");
  });
});

describe("guards", () => {
  const expectError = async (fn: (tx: Transaction) => Promise<unknown>, pattern: RegExp) => {
    const msg = await as(db, superuser, (tx) => errorOf(fn(tx)));
    assert.match(msg, pattern);
  };

  it("a provider cannot request their own listing", () =>
    expectError(async (tx) => {
      await liveWindows(tx);
      await actAs(tx, U.annadan); // Annadan is also a provider, but not of PEELS; use their own listing instead
      await tx.exec("reset role;");
      const { rows } = await tx.query<{ id: string }>("select id from public.listings where provider_id = $1 limit 1", [U.shapla]);
      await actAs(tx, U.shapla);
      return tx.query("select public.exchange_create_request($1, '')", [rows[0].id]);
    }, /WL:(not_taker|own_listing)/));

  it("only takers can request", () =>
    expectError(async (tx) => {
      await liveWindows(tx);
      await actAs(tx, U.nirob); // provider only
      return tx.query("select public.exchange_create_request($1, '')", [PEELS]);
    }, /WL:not_taker/));

  it("cannot request twice", () =>
    expectError(async (tx) => {
      await liveWindows(tx);
      await actAs(tx, U.sobuj);
      await tx.query("select public.exchange_create_request($1, '')", [PEELS]);
      return tx.query("select public.exchange_create_request($1, '')", [PEELS]);
    }, /WL:already_requested/));

  it("only the provider can accept", () =>
    expectError(async (tx) => {
      await liveWindows(tx);
      await actAs(tx, U.sobuj);
      const { rows } = await tx.query<{ id: string }>("select public.exchange_create_request($1, '') as id", [PEELS]);
      return tx.query("select public.exchange_accept_request($1)", [rows[0].id]);
    }, /WL:not_allowed/));

  it("a reserved listing cannot accept a second request", () =>
    expectError(async (tx) => {
      await liveWindows(tx);
      await actAs(tx, U.annadan);
      const other = (await tx.query<{ id: string }>("select public.exchange_create_request($1, '') as id", [PEELS])).rows[0].id;
      await requestAndAccept(tx);
      await actAs(tx, U.shapla);
      return tx.query("select public.exchange_accept_request($1)", [other]);
    }, /WL:not_available/));

  it("messaging requires an accepted request (FR-5.3)", () =>
    expectError(async (tx) => {
      await liveWindows(tx);
      await actAs(tx, U.sobuj);
      const { rows } = await tx.query<{ id: string }>("select public.exchange_create_request($1, '') as id", [PEELS]);
      return tx.query("select public.exchange_send_message($1, 'hi')", [rows[0].id]);
    }, /WL:not_allowed/));

  it("a pickup must be inside the availability window (FR-6.1)", () =>
    expectError(async (tx) => {
      const r = await requestAndAccept(tx);
      await actAs(tx, U.sobuj);
      return tx.query("select public.exchange_propose_pickup($1, $2)", [r, inHours(24 * 10)]);
    }, /WL:outside_window/));

  it("a pickup cannot be in the past", () =>
    expectError(async (tx) => {
      const r = await requestAndAccept(tx);
      await actAs(tx, U.sobuj);
      return tx.query("select public.exchange_propose_pickup($1, $2)", [r, inHours(-1)]);
    }, /WL:time_past/));

  it("you cannot confirm your own proposed time", () =>
    expectError(async (tx) => {
      const r = await requestAndAccept(tx);
      await actAs(tx, U.sobuj);
      await tx.query("select public.exchange_propose_pickup($1, $2)", [r, inHours(5)]);
      return tx.query("select public.exchange_confirm_pickup($1)", [r]);
    }, /WL:own_proposal/));

  it("handover needs an agreed pickup time", () =>
    expectError(async (tx) => {
      const r = await requestAndAccept(tx);
      await actAs(tx, U.sobuj);
      return tx.query("select public.exchange_confirm_handover($1)", [r]);
    }, /WL:pickup_not_confirmed/));

  it("a for-sale listing cannot be handed over before payment (FR-7)", () =>
    expectError(async (tx) => {
      const r = await requestAndAccept(tx, OIL);
      await actAs(tx, U.sobuj);
      await tx.query("select public.exchange_propose_pickup($1, $2)", [r, inHours(5)]);
      await actAs(tx, U.shapla);
      await tx.query("select public.exchange_confirm_pickup($1)", [r]);
      return tx.query("select public.exchange_confirm_handover($1)", [r]);
    }, /WL:payment_required/));

  it("an outsider cannot touch someone else's exchange", () =>
    expectError(async (tx) => {
      const r = await requestAndAccept(tx);
      await actAs(tx, U.nirob);
      return tx.query("select public.exchange_cancel($1, '')", [r]);
    }, /WL:not_allowed/));

  it("owners cannot reserve or collect a listing by hand", () =>
    expectError(async (tx) => {
      await liveWindows(tx);
      await actAs(tx, U.shapla);
      return tx.query("update public.listings set status = 'reserved' where id = $1", [PEELS]);
    }, /WL:listing_locked/));

  it("requests cannot be written directly any more", async () => {
    const msg = await as(db, user(U.sobuj), (tx) =>
      errorOf(tx.query("update public.requests set status = 'accepted' where taker_id = $1", [U.sobuj])),
    );
    assert.match(msg, /permission denied/);
  });
});

describe("cancel and reschedule", () => {
  it("cancelling an accepted exchange makes the listing available again", async () => {
    const status = await as(db, superuser, async (tx) => {
      const r = await requestAndAccept(tx);
      await actAs(tx, U.sobuj);
      await tx.query("select public.exchange_cancel($1, 'Truck broke down')", [r]);
      await tx.exec("reset role;");
      return (await tx.query<{ status: string }>("select status from public.listings where id = $1", [PEELS])).rows[0].status;
    });
    assert.equal(status, "available");
  });

  it("re-proposing a confirmed time becomes 'rescheduled' and resets confirmations", async () => {
    const pickup = await as(db, superuser, async (tx) => {
      const r = await requestAndAccept(tx);
      await actAs(tx, U.sobuj);
      await tx.query("select public.exchange_propose_pickup($1, $2)", [r, inHours(5)]);
      await actAs(tx, U.shapla);
      await tx.query("select public.exchange_confirm_pickup($1)", [r]);
      await tx.query("select public.exchange_propose_pickup($1, $2)", [r, inHours(8)]);
      await tx.exec("reset role;");
      return (await tx.query<{ status: string; proposed_by: string }>("select status, proposed_by from public.pickups where request_id = $1", [r])).rows[0];
    });
    assert.deepEqual(pickup, { status: "rescheduled", proposed_by: U.shapla });
  });
});

describe("impact conversion", () => {
  it("converts units to kg as documented", async () => {
    const { rows } = await db.query<{ a: string; b: string; c: string; d: string; e: string }>(`select
      public.quantity_to_kg(10, 'kg', 'edible_food') as a,
      public.quantity_to_kg(10, 'litre', 'energy_feedstock') as b,
      public.quantity_to_kg(10, 'item', 'edible_food') as c,
      public.quantity_to_kg(10, 'bag', 'plastic_recyclable') as d,
      public.quantity_to_kg(10, 'bag', 'organic_compostable') as e,
      public.quantity_to_kg(10, 'item', 'paper_cardboard') as f,
      public.quantity_to_kg(10, 'bag', 'paper_cardboard') as g,
      public.quantity_to_kg(10, 'item', 'glass_metal') as h,
      public.quantity_to_kg(10, 'bag', 'glass_metal') as i`);
    assert.deepEqual(rows[0], { a: "10.00", b: "9.20", c: "4.00", d: "20.00", e: "50.00", f: "2.00", g: "30.00", h: "2.50", i: "50.00" });
  });
});

describe("my_requests", () => {
  it("shows each side its own exchanges, with the other party", async () => {
    const result = await as(db, superuser, async (tx) => {
      await actAs(tx, U.purnota);
      const out = (await tx.query<{ side: string; counterpart_name: string; unread_messages: number; counterpart_phone: string | null }>(
        "select side, counterpart_name, unread_messages, counterpart_phone from public.my_requests('outgoing') where request_id = '20000000-0000-4000-a000-000000000005'",
      )).rows;
      await actAs(tx, U.shapla);
      const inc = (await tx.query<{ side: string }>("select side from public.my_requests('incoming') where request_id = '20000000-0000-4000-a000-000000000005'")).rows;
      await actAs(tx, U.nirob);
      const none = (await tx.query("select 1 from public.my_requests(null, '20000000-0000-4000-a000-000000000005')")).rows;
      return { out, inc, none };
    });
    assert.equal(result.out[0].side, "taker");
    assert.equal(result.out[0].counterpart_name, "Shapla Restaurant");
    assert.equal(result.out[0].unread_messages, 1, "one unread message from the provider in the seed");
    assert.ok(result.out[0].counterpart_phone, "phone shared on an accepted exchange");
    assert.equal(result.inc[0].side, "provider");
    assert.equal(result.none.length, 0, "outsiders see nothing");
  });
});
