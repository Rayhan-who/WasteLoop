import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { AdminAction } from "@/components/admin/admin-action";
import { handleReportAction, removeListingAction, setSuspendedAction } from "@/lib/actions/admin";
import type { ReportReason } from "@/lib/report-reasons";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.tabs"))("reports") };
}

/** FR-11.1 reports queue: open first; remove the listing / suspend the user, then close the report. */
export default async function AdminReportsPage() {
  const [t, tReasons, format, supabase] = await Promise.all([getTranslations("admin.reports"), getTranslations("report.reasons"), getFormatter(), createClient()]);
  const { data } = await supabase
    .from("reports")
    .select("id, target_type, target_id, reason, detail, status, created_at, reporter:profiles!reports_reporter_id_fkey(id, display_name)")
    .order("status", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(100);
  const reports = data ?? [];

  return reports.length === 0 ? (
    <p className="rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface p-8 text-center text-wl-ink-soft">{t("empty")}</p>
  ) : (
    <ul className="space-y-3">
      {reports.map((r) => {
        const reporter = Array.isArray(r.reporter) ? r.reporter[0] : r.reporter;
        const open = r.status === "open";
        return (
          <li key={r.id} className="space-y-2 wl-card rounded-3xl border border-wl-border bg-wl-surface p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={open ? "rounded-full bg-wl-pending-tint px-2.5 py-1 text-xs text-wl-pending-text" : "rounded-full bg-wl-chrome-soft px-2.5 py-1 text-xs"}>
                {t(`status.${r.status as "open" | "actioned" | "dismissed"}`)}
              </span>
              <span className="text-sm font-medium">{tReasons(r.reason as ReportReason)}</span>
              <span className="text-xs text-wl-ink-muted">{format.dateTime(new Date(r.created_at), { dateStyle: "medium", timeStyle: "short" })}</span>
            </div>
            <p className="text-sm">
              {t(r.target_type === "listing" ? "listing" : "user")}:{" "}
              <Link href={r.target_type === "listing" ? `/listings/${r.target_id}` : `/admin/users/${r.target_id}`} className="underline underline-offset-4">
                {t("open")}
              </Link>
              {reporter ? <span className="text-wl-ink-soft"> · {t("by", { name: reporter.display_name })}</span> : null}
            </p>
            {r.detail ? <p className="rounded-xl bg-wl-chrome-soft p-2 text-sm">{r.detail}</p> : null}
            {open ? (
              <div className="flex flex-wrap gap-2">
                {r.target_type === "listing" ? (
                  <AdminAction label={t("removeListing")} title={t("removeListing")} confirmLabel={t("removeListing")} note="required" tone="danger" action={removeListingAction.bind(null, r.target_id)} />
                ) : (
                  <AdminAction label={t("suspendUser")} title={t("suspendUser")} confirmLabel={t("suspendUser")} note="required" tone="danger" action={setSuspendedAction.bind(null, r.target_id, true)} />
                )}
                <AdminAction label={t("markActioned")} title={t("markActioned")} confirmLabel={t("markActioned")} note="optional" tone="primary" action={handleReportAction.bind(null, r.id, "actioned")} />
                <AdminAction label={t("dismiss")} title={t("dismiss")} confirmLabel={t("dismiss")} note="optional" action={handleReportAction.bind(null, r.id, "dismissed")} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
