import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  InvalidTransitionError,
  assertPickupAction,
  assertPickupTime,
  assertRequestAction,
  pickupActions,
  requestActions,
  type ExchangeState,
  canDeleteListing,
  canEditListing,
  listingActionsFrom,
  nextListingStatus,
} from "@/lib/exchange/transitions";
import type { ListingStatus } from "@/lib/domain";

const now = new Date("2026-11-10T12:00:00+06:00");
const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);
const ctx = (status: ListingStatus, from = hours(-1), until = hours(5)) => ({ status, availableFrom: from, availableUntil: until, now });

const throwsWith = (fn: () => unknown, reason: InvalidTransitionError["reason"]) =>
  assert.throws(fn, (e: unknown) => e instanceof InvalidTransitionError && e.reason === reason);

describe("listing transitions — allowed", () => {
  it("draft → available (publish)", () => assert.equal(nextListingStatus("publish", ctx("draft")), "available"));
  it("expired → available (republish with a new window)", () => assert.equal(nextListingStatus("publish", ctx("expired")), "available"));
  it("available → paused (pause)", () => assert.equal(nextListingStatus("pause", ctx("available")), "paused"));
  it("paused → available (resume)", () => assert.equal(nextListingStatus("resume", ctx("paused")), "available"));
});

describe("listing transitions — guards throw", () => {
  for (const status of ["available", "reserved", "collected", "paused", "removed"] as const) {
    it(`cannot publish from ${status}`, () => throwsWith(() => nextListingStatus("publish", ctx(status)), "not_allowed"));
  }
  for (const status of ["draft", "reserved", "collected", "paused", "expired", "removed"] as const) {
    it(`cannot pause from ${status}`, () => throwsWith(() => nextListingStatus("pause", ctx(status)), "not_allowed"));
  }
  for (const status of ["draft", "available", "reserved", "collected", "expired", "removed"] as const) {
    it(`cannot resume from ${status}`, () => throwsWith(() => nextListingStatus("resume", ctx(status)), "not_allowed"));
  }

  it("cannot publish when the window has already ended (FR-3.5)", () =>
    throwsWith(() => nextListingStatus("publish", ctx("draft", hours(-10), hours(-1))), "window_passed"));
  it("cannot resume when the window has already ended", () =>
    throwsWith(() => nextListingStatus("resume", ctx("paused", hours(-10), hours(-1))), "window_passed"));
  it("rejects a window that ends before it starts", () =>
    throwsWith(() => nextListingStatus("publish", ctx("draft", hours(5), hours(2))), "window_invalid"));
  it("pausing does not need a valid window", () =>
    assert.equal(nextListingStatus("pause", ctx("available", hours(-10), hours(-1))), "paused"));
});

describe("listing permissions", () => {
  it("lists the actions available from each status", () => {
    assert.deepEqual(listingActionsFrom("draft"), ["publish"]);
    assert.deepEqual(listingActionsFrom("available"), ["pause"]);
    assert.deepEqual(listingActionsFrom("paused"), ["resume"]);
    assert.deepEqual(listingActionsFrom("reserved"), []);
  });

  it("reserved, collected and removed listings are locked", () => {
    for (const s of ["reserved", "collected", "removed"] as const) {
      assert.equal(canEditListing(s), false);
      assert.equal(canDeleteListing(s), false);
    }
    for (const s of ["draft", "available", "paused", "expired"] as const) {
      assert.equal(canEditListing(s), true);
      assert.equal(canDeleteListing(s), true);
    }
  });
});

// ---------------------------------------------------------------------------
// Requests and pickups
// ---------------------------------------------------------------------------
const base = (over: Partial<ExchangeState> = {}): ExchangeState => ({
  side: "provider",
  requestStatus: "pending",
  listingStatus: "available",
  forSale: false,
  paid: false,
  pickup: null,
  availableUntil: hours(5),
  now,
  ...over,
});
const pickup = (over: Partial<NonNullable<ExchangeState["pickup"]>> = {}): NonNullable<ExchangeState["pickup"]> => ({
  status: "proposed",
  proposedByMe: false,
  scheduledAt: hours(3),
  myHandoverConfirmed: false,
  ...over,
});

describe("request transitions", () => {
  it("provider can accept or decline a pending request", () => assert.deepEqual(requestActions(base()), ["accept", "decline"]));
  it("taker can only withdraw a pending request", () => assert.deepEqual(requestActions(base({ side: "taker" })), ["withdraw"]));
  it("a reserved listing cannot accept another request", () => assert.deepEqual(requestActions(base({ listingStatus: "reserved" })), ["decline"]));
  it("an expired window cannot be accepted", () => assert.deepEqual(requestActions(base({ availableUntil: hours(-1) })), ["decline"]));
  it("either side can cancel an accepted exchange", () => {
    assert.deepEqual(requestActions(base({ requestStatus: "accepted" })), ["cancel"]);
    assert.deepEqual(requestActions(base({ requestStatus: "accepted", side: "taker" })), ["cancel"]);
  });
  it("a completed exchange cannot be cancelled", () =>
    assert.deepEqual(requestActions(base({ requestStatus: "accepted", pickup: pickup({ status: "completed" }) })), []));
  for (const status of ["declined", "withdrawn", "cancelled"] as const) {
    it("no actions on a " + status + " request", () => assert.deepEqual(requestActions(base({ requestStatus: status })), []));
  }
  it("taker cannot accept (throws)", () => assert.throws(() => assertRequestAction("accept", base({ side: "taker" })), InvalidTransitionError));
  it("provider cannot withdraw (throws)", () => assert.throws(() => assertRequestAction("withdraw", base()), InvalidTransitionError));
});

describe("pickup transitions", () => {
  const accepted = (over: Partial<ExchangeState> = {}) => base({ requestStatus: "accepted", ...over });

  it("no pickup yet → propose", () => assert.deepEqual(pickupActions(accepted()), ["propose"]));
  it("nothing to do before acceptance", () => assert.deepEqual(pickupActions(base()), []));
  it("the other side can confirm a proposed time", () =>
    assert.deepEqual(pickupActions(accepted({ pickup: pickup() })), ["confirmTime", "reschedule", "cancelPickup"]));
  it("you cannot confirm your own proposal", () =>
    assert.throws(() => assertPickupAction("confirmTime", accepted({ pickup: pickup({ proposedByMe: true }) })), InvalidTransitionError));
  it("a confirmed time allows handover confirmation", () =>
    assert.ok(pickupActions(accepted({ pickup: pickup({ status: "confirmed" }) })).includes("confirmHandover")));
  it("handover is not offered twice to the same side", () =>
    assert.ok(!pickupActions(accepted({ pickup: pickup({ status: "confirmed", myHandoverConfirmed: true }) })).includes("confirmHandover")));
  it("handover is blocked before payment on a for-sale listing", () =>
    assert.throws(() => assertPickupAction("confirmHandover", accepted({ forSale: true, pickup: pickup({ status: "confirmed" }) })), InvalidTransitionError));
  it("the taker is offered payment on an unpaid for-sale exchange", () =>
    assert.ok(pickupActions(accepted({ side: "taker", forSale: true })).includes("pay")));
  it("free listings never offer payment (FR-7.3)", () => assert.ok(!pickupActions(accepted({ side: "taker", forSale: false })).includes("pay")));
  it("a cancelled pickup can be proposed again", () => assert.deepEqual(pickupActions(accepted({ pickup: pickup({ status: "cancelled" }) })), ["propose"]));
  it("nothing after completion", () => assert.deepEqual(pickupActions(accepted({ pickup: pickup({ status: "completed" }) })), []));
});

describe("pickup time (FR-6.1)", () => {
  const window = { from: hours(-1), until: hours(10) };
  it("accepts a future time inside the window", () => assert.doesNotThrow(() => assertPickupTime(hours(2), window, now)));
  it("rejects a past time", () => assert.throws(() => assertPickupTime(hours(-0.5), window, now), InvalidTransitionError));
  it("rejects a time outside the window", () => assert.throws(() => assertPickupTime(hours(12), window, now), InvalidTransitionError));
});
