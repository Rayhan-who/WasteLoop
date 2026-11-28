import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { requestTime } from "@/lib/clock";
import { detectAnomalies } from "@/lib/ml";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin"))("title") };
}

/** FR-11.1 metrics overview. Counts are head-only SQL counts under the admin RLS policies. */
export default async function AdminOverview() {
  const [t, format, supabase] = await Promise.all([getTranslations("admin.overview"), getFormatter(), createClient()]);
  const head = { count: "exact" as const, head: true };
  const [users, suspended, live, reserved, completed, openReports, pendingVerifications, removals, impact] = await Promise.all([
    supabase.from("profiles").select("id", head),
    supabase.from("profiles").select("id", head).eq("is_suspended", true),
    supabase.from("listings").select("id", head).eq("status", "available"),
    supabase.from("listings").select("id", head).eq("status", "reserved"),
    supabase.from("pickups").select("id", head).eq("status", "completed"),
    supabase.from("reports").select("id", head).eq("status", "open"),
    supabase.from("organisations").select("id", head).eq("verification_status", "pending"),
    supabase.from("data_removal_requests").select("id", head).eq("status", "open"),
    supabase.rpc("public_impact_stats"),
  ]);
  // FR-11.4 (deferred ML): anomaly detection. Null today; moderators work from user reports.
  const anomalies = await detectAnomalies({ since: new Date(requestTime() - 7 * 86_400_000).toISOString() });

  const cards: { label: string; value: number; href?: string; attention?: boolean }[] = [
    { label: t("users"), value: users.count ?? 0, href: "/admin/users" },
    { label: t("suspended"), value: suspended.count ?? 0, href: "/admin/users?filter=suspended" },
    { label: t("liveListings"), value: live.count ?? 0, href: "/admin/listings" },
    { label: t("reserved"), value: reserved.count ?? 0, href: "/admin/listings?status=reserved" },
    { label: t("completed"), value: completed.count ?? 0 },
    { label: t("kg"), value: Math.round(Number(impact.data?.[0]?.kg_diverted ?? 0)) },
    { label: t("openReports"), value: openReports.count ?? 0, href: "/admin/reports", attention: (openReports.count ?? 0) > 0 },
    { label: t("pendingVerifications"), value: pendingVerifications.count ?? 0, href: "/admin/verifications", attention: (pendingVerifications.count ?? 0) > 0 },
    { label: t("removalRequests"), value: removals.count ?? 0, href: "/admin/users#removals", attention: (removals.count ?? 0) > 0 },
  ];

  return (
    <div className="space-y-5">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {cards.map((c) => {
          const inner = (
            <div className={cn("h-full rounded-2xl border bg-wl-surface p-4", c.attention ? "border-wl-pending" : "border-wl-border")}>
              <p className={cn("text-2xl font-medium", c.attention && "text-wl-pending-text")}>{format.number(c.value)}</p>
              <p className="text-sm text-wl-ink-soft">{c.label}</p>
            </div>
          );
          return <li key={c.label}>{c.href ? <Link href={c.href}>{inner}</Link> : inner}</li>;
        })}
      </ul>
      {anomalies && anomalies.value.length > 0 ? (
        <p className="rounded-xl bg-wl-pending-tint p-3 text-sm text-wl-pending-text">{t("anomalies", { count: anomalies.value.length })}</p>
      ) : null}
    </div>
  );
}
