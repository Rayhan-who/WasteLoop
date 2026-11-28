import type { ListingStatus } from "@/lib/domain";

/**
 * Listing status colours (Build Prompt §7.5, rule 6):
 * available → primary, reserved → pending (amber), collected → success,
 * paused/expired → soft ink (contrast-checked), removed → danger. Always paired with a text label.
 */
export const LISTING_STATUS_STYLES: Record<ListingStatus, string> = {
  draft: "border-wl-grey-200 bg-wl-surface text-wl-ink-soft",
  available: "border-transparent bg-wl-primary-tint text-wl-primary",
  reserved: "border-transparent bg-wl-pending-tint text-wl-pending-text",
  collected: "border-transparent bg-wl-success-tint text-wl-success",
  paused: "border-wl-grey-200 bg-wl-paper text-wl-ink-soft",
  expired: "border-wl-grey-200 bg-wl-paper text-wl-ink-soft",
  removed: "border-wl-danger bg-wl-surface text-wl-danger",
};

/** Request status chips. Amber is reserved for waiting states (§7.5). */
export const REQUEST_STATUS_STYLES: Record<"pending" | "accepted" | "completed" | "declined" | "cancelled" | "withdrawn", string> = {
  pending: "border-transparent bg-wl-pending-tint text-wl-pending-text",
  accepted: "border-transparent bg-wl-primary-tint text-wl-primary",
  completed: "border-transparent bg-wl-success-tint text-wl-success",
  declined: "border-wl-grey-200 bg-wl-paper text-wl-ink-soft",
  cancelled: "border-wl-grey-200 bg-wl-paper text-wl-ink-soft",
  withdrawn: "border-wl-grey-200 bg-wl-paper text-wl-ink-soft",
};
