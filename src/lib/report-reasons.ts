/** Reasons a listing or user can be reported for (FR-8.3). Mirrors the CHECK on reports.reason. */
export const REPORT_REASONS = ["spam", "unsafe_food", "misleading", "harassment", "prohibited_item", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Screenshots a report may carry (mirrors reports_evidence_max). */
export const MAX_REPORT_SCREENSHOTS = 3;
/** A report needs a description so moderators can verify it. */
export const MIN_REPORT_DETAIL = 10;
export const MAX_REPORT_DETAIL = 1000;
export const REPORT_EVIDENCE_BUCKET = "report-evidence";
