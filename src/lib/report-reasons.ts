/** Reasons a listing or user can be reported for (FR-8.3). Mirrors the CHECK on reports.reason. */
export const REPORT_REASONS = ["spam", "unsafe_food", "misleading", "harassment", "prohibited_item", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
