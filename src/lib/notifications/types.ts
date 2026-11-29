/**
 * Every notification type (FR-9.1), grouped for the preferences screen.
 * Preferences are stored per type; the settings UI sets them per group.
 */
export const NOTIFICATION_GROUPS = {
  listings: ["listing.match", "listing.expired", "listing.removed"],
  requests: ["request.new", "request.accepted", "request.declined", "request.withdrawn", "request.reserved_elsewhere", "exchange.cancelled"],
  messages: ["message.new"],
  pickups: ["pickup.proposed", "pickup.rescheduled", "pickup.confirmed", "pickup.cancelled", "pickup.reminder", "handover.confirmed", "exchange.completed"],
  payments: ["payment.received", "payment.paid"],
  reviews: ["review.new"],
  account: ["verification.approved", "verification.rejected", "verification.more_info", "account.suspended", "report.actioned", "report.dismissed"],
} as const;

export type NotificationGroup = keyof typeof NOTIFICATION_GROUPS;
export type NotificationType = (typeof NOTIFICATION_GROUPS)[NotificationGroup][number];
export const NOTIFICATION_TYPES = Object.values(NOTIFICATION_GROUPS).flat() as NotificationType[];
export const CHANNELS = ["in_app", "email", "sms"] as const;
export type Channel = (typeof CHANNELS)[number];

/** Default when a user has saved nothing: in-app only (e-mail and SMS are opt-in). */
export const DEFAULT_CHANNELS: Channel[] = ["in_app"];
