/** Wallet (demo balance): welcome credit, payments and refunds, balance check. */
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
const balance = async (tx: Transaction, uid: string) => {
  await actAs(tx, uid);
  return Number((await tx.query<{ b: string }>("select public.my_wallet_balance() as b")).rows[0].b);
};

describe("wallet", () => {
  it("every member starts with ৳5,000; the seeded sale moved ৳600 from Purnota to Nirob", async () => {
    const r = await as(db, superuser, async (tx) => ({
      sobuj: await balance(tx, U.sobuj),
      purnota: await balance(tx, U.purnota),
      nirob: await balance(tx, U.nirob),
    }));
    assert.deepEqual(r, { sobuj: 5000, purnota: 4400, nirob: 5600 });
  });

  it("new members get the welcome credit at sign-up", async () => {
    const b = await as(db, superuser, async (tx) => {
      const id = "00000000-0000-4000-a000-000000000999";
      await tx.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, 'new@wasteloop.test', '{}'::jsonb)", [id]);
      return balance(tx, id);
    });
    assert.equal(b, 5000);
  });

  it("members see only their own entries and cannot write or edit the ledger", async () => {
    const rows = await as(db, user(U.sobuj), async (tx) => (await tx.query<{ user_id: string }>("select user_id from public.wallet_entries")).rows);
    assert.ok(rows.length === 1 && rows.every((x) => x.user_id === U.sobuj));
    const insert = await as(db, user(U.sobuj), (tx) =>
      errorOf(tx.query("insert into public.wallet_entries (user_id, amount, kind) values ($1, 100000, 'adjustment')", [U.sobuj])),
    );
    assert.match(insert, /permission denied/);
    const edit = await as(db, superuser, (tx) => errorOf(tx.query("update public.wallet_entries set amount = 1 where user_id = $1", [U.sobuj])));
    assert.match(edit, /append-only/);
  });

  it("a paid sale moves the price; a refund moves it back; repeats change nothing", async () => {
    const r = await as(db, superuser, async (tx) => {
      await actAs(tx, U.purnota);
      const id = (await tx.query<{ id: string }>("select public.payment_start($1) as id", [R.petAccepted])).rows[0].id;
      await tx.exec("reset role;");
      await tx.query("select public.payment_record_result($1, 'paid', 'mock_w1')", [id]);
      await tx.query("select public.payment_record_result($1, 'paid', 'mock_w1')", [id]);
      const afterPay = { purnota: await balance(tx, U.purnota), shapla: await balance(tx, U.shapla) };
      await tx.exec("reset role;");
      await tx.query("update public.transactions set status = 'refunded' where id = $1", [id]);
      const afterRefund = { purnota: await balance(tx, U.purnota), shapla: await balance(tx, U.shapla) };
      return { afterPay, afterRefund };
    });
    assert.deepEqual(r.afterPay, { purnota: 4100, shapla: 5300 }); // ৳300 PET bottles
    assert.deepEqual(r.afterRefund, { purnota: 4400, shapla: 5000 });
  });

  it("you cannot start a payment you cannot afford", async () => {
    const msg = await as(db, superuser, async (tx) => {
      await tx.query("update public.listings set price_amount = 99999 where id = (select listing_id from public.requests where id = $1)", [R.petAccepted]);
      await actAs(tx, U.purnota);
      return errorOf(tx.query("select public.payment_start($1)", [R.petAccepted]));
    });
    assert.match(msg, /WL:insufficient_balance/);
  });

  it("anonymous visitors cannot read balances", async () => {
    const anon = await as(db, superuser, async (tx) => {
      await tx.exec("reset role; set local role anon;");
      return errorOf(tx.query("select public.my_wallet_balance()"));
    });
    assert.match(anon, /permission denied/);
  });
});
