import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Inbox, MessageSquare, Send } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { ListingImage } from "@/components/listings/listing-card";
import { Button } from "@/components/ui/button";
import { REQUEST_STATUS_STYLES } from "@/lib/design/status";
import type { WasteType } from "@/lib/domain";
import { listingPhotoUrl } from "@/lib/listings/queries";
import { clusterRoutes } from "@/lib/ml";
import { getCurrentProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("requests") };
}

type Tab = "incoming" | "outgoing";

/** FR-5.x incoming (as provider) and outgoing (as taker) requests. */
export default async function RequestsPage({ searchParams }: PageProps<"/requests">) {
  const [t, tStatus, format, profile, supabase, params] = await Promise.all([
    getTranslations("requests"),
    getTranslations("requestStatus"),
    getFormatter(),
    getCurrentProfile(),
    createClient(),
    searchParams,
  ]);
  const defaultTab: Tab = profile?.roles.includes("provider") ? "incoming" : "outgoing";
  const tab: Tab = params.tab === "incoming" || params.tab === "outgoing" ? params.tab : defaultTab;

  const [incoming, outgoing] = await Promise.all([
    supabase.rpc("my_requests", { p_side: "incoming" }),
    supabase.rpc("my_requests", { p_side: "outgoing" }),
  ]);
  const rows = (tab === "incoming" ? incoming.data : outgoing.data) ?? [];
  const covers = await Promise.all(rows.map((r) => listingPhotoUrl(r.cover_photo_path)));

  // FR-6.4 (deferred ML): group the taker's agreed pickups into routes. Null today; left out of the UI.
  if (tab === "outgoing") {
    await clusterRoutes(rows.filter((r) => r.pickup_status === "confirmed").map((r) => r.request_id as string));
  }

  const count = (list: typeof rows | null) => (list ?? []).filter((r) => r.request_status === "pending" || r.request_status === "accepted").length;

  return (
    <>
      <PageBanner title={t("title")} subtitle={t("subtitle")} />
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6 md:px-8">
        <nav aria-label={t("tabsLabel")} className="flex gap-2">
          {(["incoming", "outgoing"] as const).map((k) => (
            <Link
              key={k}
              href={`/requests?tab=${k}`}
              aria-current={tab === k ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm",
                tab === k ? "border-wl-inverse bg-wl-inverse text-wl-on-inverse" : "border-wl-border bg-wl-surface hover:border-wl-grey-300",
              )}
            >
              {k === "incoming" ? <Inbox aria-hidden className="size-4" /> : <Send aria-hidden className="size-4" />}
              {t(`tabs.${k}`)}
              <span className="opacity-60">{format.number(count(k === "incoming" ? incoming.data : outgoing.data))}</span>
            </Link>
          ))}
        </nav>

        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface px-6 py-14 text-center">
            {tab === "incoming" ? <Inbox aria-hidden className="size-10 text-wl-ink-muted" /> : <Send aria-hidden className="size-10 text-wl-ink-muted" />}
            <h2 className="text-lg font-medium">{t(`empty.${tab}`)}</h2>
            <p className="max-w-sm text-wl-ink-soft">{t(`emptyHint.${tab}`)}</p>
            <Button asChild className="rounded-full">
              <Link href={tab === "incoming" ? "/listings/new" : "/marketplace"}>{t(`emptyCta.${tab}`)}</Link>
            </Button>
          </div>
        ) : (
          <ul className="space-y-3">
            {rows.map((r, i) => {
              const done = r.pickup_status === "completed";
              const statusKey = done ? "completed" : (r.request_status as "pending" | "accepted" | "declined" | "cancelled" | "withdrawn");
              return (
                <li key={r.request_id}>
                  <Link
                    href={`/requests/${r.request_id}`}
                    className="flex gap-4 wl-card rounded-3xl border border-wl-border bg-wl-surface p-3 transition-shadow hover:shadow-[0_12px_32px_-16px_rgb(0_0_0/0.35)]"
                  >
                    <ListingImage type={r.waste_type as WasteType} photoUrl={covers[i]} alt={r.listing_title ?? ""} sizes="96px" className="size-20 shrink-0 rounded-xl sm:size-24" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("rounded-full border px-2.5 py-0.5 text-xs", REQUEST_STATUS_STYLES[statusKey])}>{tStatus(statusKey)}</span>
                        {r.unread_messages ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-wl-danger px-2 py-0.5 text-xs text-wl-on-inverse">
                            <MessageSquare aria-hidden className="size-3" />
                            {t("unread", { count: r.unread_messages })}
                          </span>
                        ) : null}
                      </div>
                      <p className="truncate font-medium">{r.listing_title}</p>
                      <p className="truncate text-sm text-wl-ink-soft">{t(tab === "incoming" ? "from" : "to", { name: r.counterpart_name ?? "" })}</p>
                      {r.pickup_at && (r.pickup_status === "confirmed" || r.pickup_status === "proposed" || r.pickup_status === "rescheduled") ? (
                        <p className="flex items-center gap-1 text-sm">
                          <CalendarClock aria-hidden className="size-4" />
                          {t(r.pickup_status === "confirmed" ? "pickupAt" : "pickupProposed", {
                            at: format.dateTime(new Date(r.pickup_at), { dateStyle: "medium", timeStyle: "short" }),
                          })}
                        </p>
                      ) : null}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
