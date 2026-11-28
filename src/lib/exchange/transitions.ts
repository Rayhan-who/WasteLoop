import type { ListingStatus } from "@/lib/domain";

/**
 * The exchange state machine (Build Prompt §4), as explicit guarded
 * transitions. Invalid transitions THROW; they never silently pass.
 *
 * Milestone 4 covers the listing transitions a provider performs. The
 * request and pickup machines, and the listing transitions they drive
 * (available → reserved → collected), are added in milestone 6.
 *
 *   draft ──publish──▶ available ──pause──▶ paused
 *                        ▲   │                │
 *                        │   └──(cron)──▶ expired
 *                        └────resume──────────┘
 *   expired ──republish (new window)──▶ available
 */

export type TransitionFailure = "not_allowed" | "window_passed" | "window_invalid";

export class InvalidTransitionError extends Error {
  readonly machine: "listing" | "request" | "pickup";
  readonly from: string;
  readonly action: string;
  readonly reason: TransitionFailure;

  constructor(machine: "listing" | "request" | "pickup", from: string, action: string, reason: TransitionFailure) {
    super(`Invalid ${machine} transition: ${action} from ${from} (${reason})`);
    this.name = "InvalidTransitionError";
    this.machine = machine;
    this.from = from;
    this.action = action;
    this.reason = reason;
  }
}

/** Provider-initiated listing actions. */
export type ListingAction = "publish" | "pause" | "resume";

const LISTING_ACTIONS: Record<ListingAction, { from: readonly ListingStatus[]; to: ListingStatus }> = {
  publish: { from: ["draft", "expired"], to: "available" },
  pause: { from: ["available"], to: "paused" },
  resume: { from: ["paused"], to: "available" },
};

/** Statuses in which the provider may edit the listing's details. */
export const EDITABLE_LISTING_STATUSES: readonly ListingStatus[] = ["draft", "available", "paused", "expired"];

/** Statuses in which the provider may delete the listing (the DB also refuses if it has requests). */
export const DELETABLE_LISTING_STATUSES: readonly ListingStatus[] = ["draft", "available", "paused", "expired"];

export type ListingContext = {
  status: ListingStatus;
  availableFrom: Date;
  availableUntil: Date;
  now?: Date;
};

/**
 * Validate a provider action and return the new status, or throw.
 * Making a listing available requires an availability window that is valid
 * and not already over.
 */
export function nextListingStatus(action: ListingAction, ctx: ListingContext): ListingStatus {
  const rule = LISTING_ACTIONS[action];
  if (!rule.from.includes(ctx.status)) {
    throw new InvalidTransitionError("listing", ctx.status, action, "not_allowed");
  }
  if (rule.to === "available") {
    assertWindow(ctx.availableFrom, ctx.availableUntil, ctx.now ?? new Date(), action, ctx.status);
  }
  return rule.to;
}

/** The actions available from a status, for rendering buttons. */
export function listingActionsFrom(status: ListingStatus): ListingAction[] {
  return (Object.keys(LISTING_ACTIONS) as ListingAction[]).filter((a) => LISTING_ACTIONS[a].from.includes(status));
}

export function canEditListing(status: ListingStatus): boolean {
  return EDITABLE_LISTING_STATUSES.includes(status);
}

export function canDeleteListing(status: ListingStatus): boolean {
  return DELETABLE_LISTING_STATUSES.includes(status);
}

function assertWindow(from: Date, until: Date, now: Date, action: string, status: string): void {
  if (!(until.getTime() > from.getTime())) {
    throw new InvalidTransitionError("listing", status, action, "window_invalid");
  }
  if (until.getTime() <= now.getTime()) {
    throw new InvalidTransitionError("listing", status, action, "window_passed");
  }
}

// ===========================================================================
// Requests and pickups (milestone 6). The database functions in
// supabase/migrations/013_exchange.sql enforce the same rules atomically;
// these mirror them so the UI only offers valid actions, and so each guard is
// unit-tested (tests/transitions.test.ts).
//
//   request: pending ──accept──▶ accepted ──(pickup flow)──▶ completed
//               │ └──decline──▶ declined        │
//               └──withdraw──▶ withdrawn        └──cancel──▶ cancelled
//
//   pickup:  proposed ──confirm (other side)──▶ confirmed ──both confirm handover──▶ completed
//              ▲  │                               │
//              │  └────────── propose again ──────┴──▶ rescheduled ──confirm──▶ confirmed
//              └── propose again ── cancelled ◀── cancel
// ===========================================================================

export type RequestStatus = "pending" | "accepted" | "declined" | "cancelled" | "withdrawn";
export type PickupStatus = "proposed" | "confirmed" | "rescheduled" | "completed" | "cancelled";
export type Side = "provider" | "taker";

export type RequestAction = "accept" | "decline" | "withdraw" | "cancel";
export type PickupAction = "propose" | "reschedule" | "confirmTime" | "cancelPickup" | "confirmHandover" | "pay";

export type ExchangeState = {
  side: Side;
  requestStatus: RequestStatus;
  listingStatus: ListingStatus;
  forSale: boolean;
  paid: boolean;
  pickup: {
    status: PickupStatus;
    proposedByMe: boolean;
    scheduledAt: Date;
    myHandoverConfirmed: boolean;
  } | null;
  availableUntil: Date;
  now?: Date;
};

/** Is the exchange finished (handover confirmed by both)? */
export function isCompleted(s: ExchangeState): boolean {
  return s.pickup?.status === "completed";
}

/** Request-level actions available to this side. */
export function requestActions(s: ExchangeState): RequestAction[] {
  if (s.requestStatus === "pending") {
    if (s.side === "taker") return ["withdraw"];
    const now = s.now ?? new Date();
    return s.listingStatus === "available" && s.availableUntil > now ? ["accept", "decline"] : ["decline"];
  }
  if (s.requestStatus === "accepted" && !isCompleted(s)) return ["cancel"];
  return [];
}

/** Pickup / handover / payment actions available to this side. */
export function pickupActions(s: ExchangeState): PickupAction[] {
  if (s.requestStatus !== "accepted" || isCompleted(s)) return [];
  const actions: PickupAction[] = [];
  if (s.forSale && !s.paid && s.side === "taker") actions.push("pay");
  const p = s.pickup;
  if (!p || p.status === "cancelled") {
    actions.push("propose");
    return actions;
  }
  if ((p.status === "proposed" || p.status === "rescheduled") && !p.proposedByMe) actions.push("confirmTime");
  actions.push("reschedule", "cancelPickup");
  if (p.status === "confirmed" && !p.myHandoverConfirmed && (!s.forSale || s.paid)) actions.push("confirmHandover");
  return actions;
}

function deny(machine: "request" | "pickup", from: string, action: string): never {
  throw new InvalidTransitionError(machine, from, action, "not_allowed");
}

/** Throw unless `action` is valid for this side in this state. */
export function assertRequestAction(action: RequestAction, s: ExchangeState): void {
  if (!requestActions(s).includes(action)) deny("request", s.requestStatus, action);
}

export function assertPickupAction(action: PickupAction, s: ExchangeState): void {
  if (!pickupActions(s).includes(action)) deny("pickup", s.pickup?.status ?? "none", action);
}

/** A proposed pickup time must be in the future and inside the availability window (FR-6.1). */
export function assertPickupTime(at: Date, window: { from: Date; until: Date }, now: Date = new Date()): void {
  if (at.getTime() <= now.getTime()) throw new InvalidTransitionError("pickup", "time", "propose", "window_passed");
  if (at < window.from || at > window.until) throw new InvalidTransitionError("pickup", "time", "propose", "window_invalid");
}
