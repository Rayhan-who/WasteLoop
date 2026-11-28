/** Milestone 9: scheduled jobs and the e-mail/SMS dispatch queue. */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { as, createTestDb, errorOf, superuser, user, type TestDb } from "./harness";
import { R, U } from "./fixtures";

let db: TestDb;
before(async () => {
  db = await createTestDb();
});
after(async () => {
  await db.close();
});

describe("expire_listings (FR-3.5)", () => {
  it("expires past-window listings and tells the provider", async () => {
    const r = await as(db, superuser, async (tx) => {
      await tx.query("update public.listings set available_from = now() - interval '2 days', available_until = now() - interval '1 hour' where id = '10000000-0000-4000-a000-000000000002'");
      await tx.exec("set local role service_role;");
      const n = (await tx.query<{ n: number }>("select public.expire_listings() as n")).rows[0].n;
      const left = (await tx.query("select 1 from public.listings where status = 'available' and available_until <= now()")).rows.length;
      const notes = (await tx.query("select 1 from public.notifications where type = 'listing.expired'")).rows.length;
      return { n, left, notes };
    });
    assert.ok(r.n > 0, "seeded listings with past windows exist");
    assert.equal(r.left, 0);
    assert.equal(r.notes, r.n);
  });

  it("is not callable by users", async () => {
    const msg = await as(db, user(U.shapla), (tx) => errorOf(tx.query("select public.expire_listings()")));
    assert.match(msg, /permission denied/);
  });
});

describe("send_pickup_reminders (FR-6.2)", () => {
  it("sends a 24 h reminder once, then a 2 h reminder, to both sides", async () => {
    const r = await as(db, superuser, async (tx) => {
      // Seeded confirmed pickup (PET bottles): move it 20 h ahead.
      await tx.query("update public.pickups set scheduled_at = now() + interval '20 hours' where request_id = $1", [R.petAccepted]);
      await tx.exec("set local role service_role;");
      const first = (await tx.query<{ n: number }>("select public.send_pickup_reminders() as n")).rows[0].n;
      const again = (await tx.query<{ n: number }>("select public.send_pickup_reminders() as n")).rows[0].n;
      await tx.exec("reset role;");
      await tx.query("update public.pickups set scheduled_at = now() + interval '90 minutes' where request_id = $1", [R.petAccepted]);
      await tx.exec("set local role service_role;");
      const twoHour = (await tx.query<{ n: number }>("select public.send_pickup_reminders() as n")).rows[0].n;
      const hours = (await tx.query<{ h: string }>("select params->>'hours' as h from public.notifications where type = 'pickup.reminder' order by created_at")).rows.map((x) => x.h);
      return { first, again, twoHour, hours };
    });
    assert.equal(r.first, 2);
    assert.equal(r.again, 0, "not sent twice");
    assert.equal(r.twoHour, 2);
    assert.deepEqual(r.hours, ["24", "24", "2", "2"]);
  });
});

describe("dispatch queue", () => {
  it("returns only notifications the recipient asked to e-mail or SMS", async () => {
    const r = await as(db, superuser, async (tx) => {
      await tx.query("insert into public.notification_preferences (user_id, notification_type, channels) values ($1, 'review.new', '{in_app,email}')", [U.shapla]);
      await tx.query("select public.create_notification($1, 'review.new', '{\"name\":\"X\",\"rating\":5}', '/users/x', null)", [U.shapla]);
      await tx.query("select public.create_notification($1, 'review.new', '{\"name\":\"X\",\"rating\":5}', '/users/x', null)", [U.nirob]);
      await tx.exec("set local role service_role;");
      const rows = (await tx.query<{ id: string; user_id: string; email: string; locale: string }>("select * from public.pending_notification_dispatch(50)")).rows;
      await tx.query("select public.mark_notifications_dispatched($1)", [rows.map((x) => x.id)]);
      const after = (await tx.query("select * from public.pending_notification_dispatch(50)")).rows.length;
      return { rows, after };
    });
    assert.ok(r.rows.length >= 1);
    assert.ok(r.rows.every((x) => x.user_id === U.shapla), "only the user who opted into e-mail");
    assert.equal(r.rows[0].email, "shapla@wasteloop.test");
    assert.equal(r.after, 0);
  });

  it("muting in-app alerts still keeps the row, already read", async () => {
    const read = await as(db, superuser, async (tx) => {
      await tx.query("insert into public.notification_preferences (user_id, notification_type, channels) values ($1, 'review.new', '{email}')", [U.nirob]);
      const id = (await tx.query<{ id: string }>("select public.create_notification($1, 'review.new', '{}', null, null) as id", [U.nirob])).rows[0].id;
      return (await tx.query<{ read: boolean }>("select read_at is not null as read from public.notifications where id = $1", [id])).rows[0].read;
    });
    assert.equal(read, true);
  });
});
