/** Admin insights (FR-11.1): the dashboard function is admin-only and returns live figures. */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { as, createTestDb, errorOf, user, type TestDb } from "./harness";
import { U } from "./fixtures";

let db: TestDb;
before(async () => {
  db = await createTestDb();
});
after(async () => {
  await db.close();
});

type Dash = {
  members: { total: number; suspended: number };
  roles: Record<string, number>;
  exchanges: { completed: number; requests: number };
  impact: { kg: number };
  money: { paid_total: number };
  queues: { open_reports: number; reported_accounts: number; verifications: number };
  signups_daily: { d: string; n: number }[];
  exchanges_weekly: { w: string; n: number }[];
  activity: { kind: string; at: string }[];
  top_members: { name: string; kg: number }[];
  most_reported: { name: string; n: number }[];
};

describe("admin_dashboard()", () => {
  it("only admins can call it", async () => {
    const msg = await as(db, user(U.shapla), (tx) => errorOf(tx.query("select public.admin_dashboard()")));
    assert.match(msg, /WL:not_allowed/);
  });

  it("returns members, exchanges, money, queues, trends and a feed", async () => {
    const d = await as(db, user(U.admin), async (tx) => (await tx.query<{ v: Dash }>("select public.admin_dashboard() as v")).rows[0].v);
    assert.equal(d.members.total, 8);
    assert.ok(d.roles.provider >= 3);
    assert.ok(d.exchanges.completed >= 1 && d.exchanges.requests >= d.exchanges.completed);
    assert.ok(Number(d.impact.kg) > 0);
    assert.equal(Number(d.money.paid_total), 600);
    assert.ok(d.queues.open_reports >= 1 && d.queues.reported_accounts >= 1);
    assert.equal(d.signups_daily.length, 30);
    assert.equal(d.exchanges_weekly.length, 12);
    assert.ok(d.activity.length > 0 && d.activity.length <= 20);
    const times = d.activity.map((a) => a.at);
    assert.deepEqual(times, [...times].sort().reverse(), "newest first");
    assert.ok(d.top_members.length > 0);
    assert.ok(d.most_reported.length > 0);
  });
});
