import type { FormErrorCode } from "./result";

/**
 * The exchange database functions raise errors as "WL:<code>". Map them to
 * translatable form error codes; anything unrecognised becomes "generic"
 * (raw database messages are never shown to users).
 */
const WL_CODES: Record<string, FormErrorCode> = {
  not_allowed: "notAllowed",
  not_found: "notFound",
  session_expired: "sessionExpired",
  not_taker: "notTaker",
  own_listing: "ownListing",
  not_available: "notAvailable",
  already_requested: "alreadyRequested",
  window_passed: "windowPassed",
  time_past: "timePast",
  outside_window: "outsideWindow",
  own_proposal: "ownProposal",
  pickup_not_confirmed: "pickupNotConfirmed",
  payment_required: "paymentRequired",
  already_completed: "alreadyCompleted",
  listing_locked: "listingLocked",
  not_for_sale: "notForSale",
  already_paid: "alreadyPaid",
  insufficient_balance: "insufficientBalance",
  invalid: "validation",
};

export function mapDbError(error: { message?: string; code?: string } | null | undefined): FormErrorCode {
  const match = /WL:([a-z_]+)/.exec(error?.message ?? "");
  if (match) return WL_CODES[match[1]] ?? "generic";
  if (error?.code === "42501") return "notAllowed";
  return "generic";
}
