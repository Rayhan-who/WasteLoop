import Link from "next/link";
import { Flag, Hash, ImageOff, MessageSquareText, UserRound } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { AdminAction } from "@/components/admin/admin-action";
import { handleReportAction, removeListingAction, setSuspendedAction } from "@/lib/actions/admin";
import type { ReportReason } from "@/lib/report-reasons";
import { cn } from "@/lib/utils";

export type AdminReport = {
  id: string;
  target_type: string;
  target_id: string;
  listing_ref: string | null;
  reason: string;
  detail: string | null;
  evidence_paths: string[];
  status: string;
  created_at: string;
  handled_at: string | null;
};

export type ReportSubject = {
  /** Listing title, or the reported member's name. */
  title: string | null;
  listingStatus?: string | null;
  /** Owner of the reported listing (or the reported member). */
  ownerId?: string | null;
  ownerName?: string | null;
};

/**
 * One report as a moderator sees it: the post ID, what was reported and by
 * whom, the reporter's description, their screenshots (short-lived signed
 * links to the private bucket) and, while it is open, the actions.
 */
export async function AdminReportCard({
  report: r,
  reporter,
  subject,
  shots,
  showSubject = true,
}: {
  report: AdminReport;
  reporter: { id: string; display_name: string } | null;
  subject: ReportSubject;
  shots: string[];
  showSubject?: boolean;
}) {
  const [t, tReasons, tStatus, format] = await Promise.all([
    getTranslations("admin.reports"),
    getTranslations("report.reasons"),
    getTranslations("listingStatus"),
    getFormatter(),
  ]);
  const open = r.status === "open";
  const isListing = r.target_type === "listing";
  const removed = subject.listingStatus === "removed";

  return (
    <article className={cn("wl-card space-y-3 rounded-3xl border bg-wl-surface p-4 md:p-5", open ? "border-wl-pending/50" : "border-wl-border")}>
      <header className="flex flex-wrap items-center gap-2">
        <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", open ? "bg-wl-pending-tint text-wl-pending-text" : "bg-wl-chrome-soft text-wl-ink-soft")}>
          {t(`status.${r.status as "open" | "actioned" | "dismissed"}`)}
        </span>
        {isListing && r.listing_ref ? (
          <Link
            href={`/admin/reports?status=all&q=${r.listing_ref}`}
            title={t("sameId")}
            className="rounded-md bg-wl-inverse px-2 py-0.5 font-mono text-sm font-semibold tracking-wider text-wl-on-inverse hover:opacity-90"
          >
            {r.listing_ref}
          </Link>
        ) : null}
        <span className="inline-flex items-center gap-1 text-sm font-semibold">
          <Flag aria-hidden className="size-3.5 text-wl-ink-muted" />
          {tReasons(r.reason as ReportReason)}
        </span>
        <span className="ml-auto text-xs text-wl-ink-muted">{format.dateTime(new Date(r.created_at), { dateStyle: "medium", timeStyle: "short" })}</span>
      </header>

      {showSubject ? (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {isListing ? <Hash aria-hidden className="size-4 text-wl-ink-muted" /> : <UserRound aria-hidden className="size-4 text-wl-ink-muted" />}
          <span className="text-wl-ink-soft">{t(isListing ? "listing" : "user")}:</span>
          {isListing ? (
            <Link href={`/listings/${r.target_id}`} className="font-semibold hover:underline">
              {subject.title ?? "—"}
            </Link>
          ) : (
            <Link href={`/admin/users/${r.target_id}`} className="font-semibold hover:underline">
              {subject.title ?? "—"}
            </Link>
          )}
          {isListing && subject.listingStatus ? (
            <span className={cn("rounded-full px-2 py-0.5 text-xs", removed ? "bg-wl-chrome-soft text-wl-danger" : "bg-wl-chrome-soft text-wl-ink-soft")}>
              {tStatus(subject.listingStatus as "available")}
            </span>
          ) : null}
          {isListing && subject.ownerId ? (
            <span className="text-wl-ink-soft">
              · {t("postedBy")}{" "}
              <Link href={`/admin/users/${subject.ownerId}`} className="font-medium text-wl-ink hover:underline">
                {subject.ownerName ?? "—"}
              </Link>
            </span>
          ) : null}
        </p>
      ) : null}

      <p className="text-xs text-wl-ink-soft">
        {reporter ? (
          <>
            {t("reportedBy")}{" "}
            <Link href={`/admin/users/${reporter.id}`} className="font-medium text-wl-ink hover:underline">
              {reporter.display_name}
            </Link>
          </>
        ) : null}
      </p>

      {r.detail ? (
        <p className="flex gap-2 rounded-2xl bg-wl-chrome-soft p-3 text-sm whitespace-pre-line">
          <MessageSquareText aria-hidden className="mt-0.5 size-4 shrink-0 text-wl-ink-muted" />
          {r.detail}
        </p>
      ) : null}

      {shots.length ? (
        <ul className="grid grid-cols-3 gap-2 sm:max-w-md" aria-label={t("evidence", { count: shots.length })}>
          {shots.map((u, i) => (
            <li key={u}>
              <a
                href={u}
                target="_blank"
                rel="noopener noreferrer"
                className="group block aspect-[3/4] overflow-hidden rounded-2xl border border-wl-border bg-wl-chrome-soft"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL to a private bucket */}
                <img src={u} alt={t("evidenceAlt", { n: i + 1 })} className="size-full object-cover transition-transform duration-500 group-hover:scale-105" />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="inline-flex items-center gap-1.5 text-xs text-wl-ink-muted">
          <ImageOff aria-hidden className="size-3.5" />
          {t("noEvidence")}
        </p>
      )}

      {open ? (
        <div className="flex flex-wrap gap-2 border-t border-wl-border pt-3">
          {isListing && !removed ? (
            <AdminAction label={t("removeListing")} title={t("removeListing")} confirmLabel={t("removeListing")} note="required" tone="danger" action={removeListingAction.bind(null, r.target_id)} />
          ) : null}
          {!isListing ? (
            <AdminAction label={t("suspendUser")} title={t("suspendUser")} confirmLabel={t("suspendUser")} note="required" tone="danger" action={setSuspendedAction.bind(null, r.target_id, true)} />
          ) : null}
          <AdminAction label={t("markActioned")} title={t("markActioned")} body={t("notifyNote")} confirmLabel={t("markActioned")} note="optional" tone="primary" action={handleReportAction.bind(null, r.id, "actioned")} />
          <AdminAction label={t("dismiss")} title={t("dismiss")} body={t("notifyNote")} confirmLabel={t("dismiss")} note="optional" action={handleReportAction.bind(null, r.id, "dismissed")} />
        </div>
      ) : r.handled_at ? (
        <p className="text-xs text-wl-ink-muted">{t("handledOn", { date: format.dateTime(new Date(r.handled_at), { dateStyle: "medium", timeStyle: "short" }) })}</p>
      ) : null}
    </article>
  );
}
