import type { Metadata } from "next";
import Link from "next/link";
import { CircleDot, Images, Inbox, Search } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { AdminReportCard, type ReportSubject } from "@/components/admin/report-card";
import { normalizeListingRef } from "@/lib/listing-ref";
import { REPORT_EVIDENCE_BUCKET } from "@/lib/report-reasons";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.tabs"))("reports") };
}

const FILTERS = ["open", "actioned", "dismissed", "all"] as const;
type Filter = (typeof FILTERS)[number];

/**
 * FR-11.1 reports queue. Each report carries the post ID, the reporter's
 * description and screenshots, so a moderator can check the problem at a
 * glance: open the post, look at the evidence, then remove the listing /
 * suspend the member and close the report (the reporter is told).
 */
export default async function AdminReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const sp = await searchParams;
  const filter: Filter = (FILTERS as readonly string[]).includes(String(sp.status)) ? (sp.status as Filter) : "open";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 40) : "";
  const ref = normalizeListingRef(q);
  const [t, supabase] = await Promise.all([getTranslations("admin.reports"), createClient()]);

  let query = supabase
    .from("reports")
    .select("id, target_type, target_id, listing_ref, reason, detail, evidence_paths, status, created_at, handled_at, reporter:profiles!reports_reporter_id_fkey(id, display_name)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (filter !== "all") query = query.eq("status", filter);
  if (ref) query = query.eq("listing_ref", ref);
  const [{ data }, { count: openTotal }, { count: withShots }] = await Promise.all([
    query,
    supabase.from("reports").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabase.from("reports").select("id", { count: "exact", head: true }).eq("status", "open").not("evidence_paths", "eq", "{}"),
  ]);
  const reports = data ?? [];

  // What each report is about: listings (with their owner) and members.
  const listingIds = [...new Set(reports.filter((r) => r.target_type === "listing").map((r) => r.target_id))];
  const userIds = [...new Set(reports.filter((r) => r.target_type === "user").map((r) => r.target_id))];
  const paths = reports.flatMap((r) => r.evidence_paths ?? []);
  const [listings, people, signed] = await Promise.all([
    listingIds.length
      ? ((await supabase.from("listings").select("id, title, status, provider:profiles!listings_provider_id_fkey(id, display_name, org_name)").in("id", listingIds)).data ?? [])
      : [],
    userIds.length ? ((await supabase.from("profiles").select("id, display_name, org_name").in("id", userIds)).data ?? []) : [],
    paths.length ? ((await supabase.storage.from(REPORT_EVIDENCE_BUCKET).createSignedUrls(paths, 900)).data ?? []) : [],
  ]);
  const subjects = new Map<string, ReportSubject>();
  for (const l of listings) {
    const p = Array.isArray(l.provider) ? l.provider[0] : l.provider;
    subjects.set(l.id, { title: l.title, listingStatus: l.status, ownerId: p?.id ?? null, ownerName: p ? (p.org_name ?? p.display_name) : null });
  }
  for (const p of people) subjects.set(p.id, { title: p.org_name ?? p.display_name, ownerId: p.id });
  const urls = new Map(signed.map((s) => [s.path, s.signedUrl]));

  const href = (f: Filter) => {
    const params = new URLSearchParams();
    if (f !== "open") params.set("status", f);
    if (q) params.set("q", q);
    const s = params.toString();
    return s ? `/admin/reports?${s}` : "/admin/reports";
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon={CircleDot} label={t("stats.open")} value={openTotal ?? 0} tone={openTotal ? "amber" : "plain"} />
        <Stat icon={Images} label={t("stats.withEvidence")} value={withShots ?? 0} />
        <Stat icon={Inbox} label={t("stats.showing")} value={reports.length} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label={t("filterLabel")} className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Link
              key={f}
              href={href(f)}
              aria-current={filter === f ? "page" : undefined}
              className={cn(
                "inline-flex h-11 items-center rounded-full border px-4 text-sm",
                filter === f ? "border-wl-lime bg-wl-lime font-semibold text-wl-on-lime" : "border-wl-border bg-wl-surface hover:border-wl-grey-300",
              )}
            >
              {t(f === "all" ? "filterAll" : `status.${f}`)}
            </Link>
          ))}
        </nav>
        <form role="search" className="flex min-w-0 flex-1 gap-2">
          {filter !== "open" ? <input type="hidden" name="status" value={filter} /> : null}
          <label htmlFor="admin-report-q" className="sr-only">
            {t("search")}
          </label>
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-wl-ink-muted" />
            <input
              id="admin-report-q"
              name="q"
              defaultValue={q}
              placeholder={t("search")}
              autoComplete="off"
              className="h-11 w-full rounded-full border border-wl-border bg-wl-surface pr-4 pl-10 font-mono text-base uppercase placeholder:font-sans placeholder:normal-case"
            />
          </div>
        </form>
      </div>
      {q && !ref ? <p className="text-sm text-wl-danger">{t("badId")}</p> : null}

      {reports.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-wl-grey-200 bg-wl-surface p-8 text-center text-wl-ink-soft">{t(filter === "open" && !ref ? "emptyOpen" : "empty")}</p>
      ) : (
        <ul className="space-y-3">
          {reports.map((r) => (
            <li key={r.id}>
              <AdminReportCard
                report={r}
                reporter={Array.isArray(r.reporter) ? (r.reporter[0] ?? null) : r.reporter}
                subject={subjects.get(r.target_id) ?? { title: null }}
                shots={(r.evidence_paths ?? []).map((p) => urls.get(p)).filter((u): u is string => !!u)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value, tone = "plain" }: { icon: typeof Inbox; label: string; value: number; tone?: "plain" | "amber" }) {
  return (
    <div className={cn("wl-card flex items-center gap-3 rounded-3xl border bg-wl-surface p-4", tone === "amber" ? "border-wl-pending/50" : "border-wl-border")}>
      <span aria-hidden className={cn("flex size-11 items-center justify-center rounded-2xl", tone === "amber" ? "bg-wl-pending-tint text-wl-pending-text" : "bg-wl-chrome-soft text-wl-ink-soft")}>
        <Icon className="size-5" />
      </span>
      <span>
        <span className="block font-display text-2xl font-bold tabular-nums">{value}</span>
        <span className="block text-sm text-wl-ink-soft">{label}</span>
      </span>
    </div>
  );
}
