/** Milestone 7: payments (FR-7.1–7.3) and receipts. */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Transaction } from "@electric-sql/pglite";
import { as, createTestDb, errorOf, superuser, user, type TestDb } from "./harness";
import { R, U } from "./fixtures";

let db: TestDb;
before(async () => {
  db = await createTestDb();
});
after(async () => {
  await db.close();
});

async function actAs(tx: Transaction, uid: string) {
  await tx.exec("reset role;");
  await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid, role: "authenticated" })]);
  await tx.exec("set local role authenticated;");
}

// Seed: Purnota's request on Shapla's PET bottles (for sale, ৳300) is accepted and unpaid.
const PET = R.petAccepted;

describe("payment_start", () => {
  it("the taker starts a payment for the listing price; retries reuse it", async () => {
    const r = await as(db, superuser, async (tx) => {
      await actAs(tx, U.purnota);
      const a = (await tx.query<{ id: string }>("select public.payment_start($1) as id", [PET])).rows[0].id;
      const b = (await tx.query<{ id: string }>("select public.payment_start($1) as id", [PET])).rows[0].id;
      await tx.exec("reset role;");
      const t = (await tx.query<{ amount: string; status: string }>("select amount, status from public.transactions where id = $1", [a])).rows[0];
      return { same: a === b, ...t };
    });
    assert.deepEqual(r, { same: true, amount: "300.00", status: "pending" });
  });

  it("refuses free and donation listings (FR-7.3)", async () => {
    const msg = await as(db, user(U.annadan), (tx) => errorOf(tx.query("select public.payment_start($1)", [R.iftarDone])));
    assert.match(msg, /WL:not_for_sale/);
  });

  it("only the taker can pay", async () => {
    const msg = await as(db, user(U.shapla), (tx) => errorOf(tx.query("select public.payment_start($1)", [PET])));
    assert.match(msg, /WL:not_allowed/);
  });
});

describe("payment_record_result", () => {
  it("clients cannot mark a payment as paid", async () => {
    const msg = await as(db, superuser, async (tx) => {
      await actAs(tx, U.purnota);
      const id = (await tx.query<{ id: string }>("select public.payment_start($1) as id", [PET])).rows[0].id;
      return errorOf(tx.query("select public.payment_record_result($1, 'paid', 'fake')", [id]));
    });
    assert.match(msg, /permission denied/);
  });

  it("server code records success: receipt number, notifications, idempotent", async () => {
    const r = await as(db, superuser, async (tx) => {
      await actAs(tx, U.purnota);
      const id = (await tx.query<{ id: string }>("select public.payment_start($1) as id", [PET])).rows[0].id;
      await tx.exec("reset role;");
      await tx.query("select public.payment_record_result($1, 'paid', 'mock_123')", [id]);
      await tx.query("select public.payment_record_result($1, 'paid', 'mock_123')", [id]); // repeated callback
      const t = (await tx.query<{ status: string; receipt_number: string }>("select status, receipt_number from public.transactions where id = $1", [id])).rows[0];
      const notes = (await tx.query<{ user_id: string; type: string }>("select user_id, type from public.notifications where type like 'payment.%'")).rows;
      await actAs(tx, U.shapla);
      const receipt = (await tx.query<{ receipt_number: string; payer_name: string; payee_name: string }>("select * from public.receipt_for_request($1)", [PET])).rows[0];
      await actAs(tx, U.sobuj);
      const outsider = (await tx.query("select * from public.receipt_for_request($1)", [PET])).rows.length;
      return { t, notes, receipt, outsider };
    });
    assert.equal(r.t.status, "paid");
    assert.match(r.t.receipt_number, /^WL-\d{4}-\d{6}$/);
    assert.deepEqual(r.notes.map((n) => n.type).sort(), ["payment.paid", "payment.received"]);
    assert.equal(r.receipt.payer_name, "Purnota Recyclers");
    assert.equal(r.receipt.payee_name, "Shapla Restaurant");
    assert.equal(r.outsider, 0, "outsiders cannot see the receipt");
  });

  it("after payment the handover can complete", async () => {
    const status = await as(db, superuser, async (tx) => {
      await actAs(tx, U.purnota);
      const id = (await tx.query<{ id: string }>("select public.payment_start($1) as id", [PET])).rows[0].id;
      await tx.exec("reset role;");
      await tx.query("select public.payment_record_result($1, 'paid', 'mock_1')", [id]);
      // Seeded pickup is confirmed; both confirm the handover.
      await actAs(tx, U.purnota);
      await tx.query("select public.exchange_confirm_handover($1)", [PET]);
      await actAs(tx, U.shapla);
      return (await tx.query<{ s: string }>("select public.exchange_confirm_handover($1) as s", [PET])).rows[0].s;
    });
    assert.equal(status, "completed");
  });
});
