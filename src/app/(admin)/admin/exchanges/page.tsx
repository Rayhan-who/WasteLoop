import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Banknote } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import { REQUEST_STATUS_STYLES } from "@/lib/design/status";
import type { RequestStatus, WasteType } from "@/lib/domain";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.tabs"))("exchanges") };
}

const FILTERS = ["all", "pending", "active", "completed", "stopped"] as const;
type Filter = (typeof FILTERS)[number];

/**
 * FR-11.1 every exchange on the platform: who gave what to whom, where it is
 * (requested, accepted, pickup agreed, completed, stopped) and whether it was
 * paid. Admins see the exchange, never the private chat.
 */
export default async function AdminExchangesPage({ searchParams }: PageProps<"/admin/exchanges">) {
  const params = await searchParams;
  const filter: Filter = (FILTERS as readonly string[]).includes(String(params.status)) ? (params.status as Filter) : "all";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80).toLowerCase() : "";
  const [t, tStatus, tStreams, format, supabase] = await Promise.all([
    getTranslations("admin.exchanges"),
    getTranslations("requestStatus"),
    getTranslations("streams"),
    getFormatter(),
    createClient(),
  ]);

  let query = supabase
    .from("requests")
    .select(
      "id, status, created_at, listing:listings!requests_listing_id_fkey(id, title, waste_type, provider:profiles!listings_provider_id_fkey(id, display_name, org_name)), taker:profiles!requests_taker_id_fkey(id, display_name, org_name), pickups(status, scheduled_at, completed_at), transactions(status, amount)",
    )
    .order("created_at", { ascending: false })
    .limit(300);
  if (filter === "pending") query = query.eq("status", "pending");
  if (filter === "active" || filter === "completed") query = query.eq("status", "accepted");
  if (filter === "stopped") query = query.in("status", ["declined", "cancelled", "withdrawn"]);
  const { data } = await query;

  const one = <T,>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : (v ?? undefined));
  let rows = (data ?? []).map((r) => {
    const listing = one(r.listing);
    const pickup = one(r.pickups);
    const paid = (r.transactions ?? []).find((x) => x.status === "paid");
    return { ...r, listing, provider: one(listing?.provider), taker: one(r.taker), pickup, paid, done: pickup?.status === "completed" };
  });
  if (filter === "active") rows = rows.filter((r) => !r.done);
  if (filter === "completed") rows = rows.filter((r) => r.done);
  if (q) {
    rows = rows.filter((r) =>
      [r.listing?.title, r.provider?.org_name, r.provider?.display_name, r.taker?.org_name, r.taker?.display_name].some((s) => (s ?? "").toLowerCase().includes(q)),
    );
  }
  const name = (p?: { display_name: string; org_name: string | null }) => (p ? (p.org_name ?? p.display_name) : "—");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label={t("filterLabel")} className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Link
              key={f}
              href={f === "all" ? "/admin/exchanges" : `/admin/exchanges?status=${f}`}
              aria-current={filter === f ? "page" : undefined}
              className={cn(
                "inline-flex h-11 items-center rounded-full border px-4 text-sm",
                filter === f ? "border-wl-lime bg-wl-lime font-semibold text-wl-on-lime" : "border-wl-border bg-wl-surface hover:border-wl-grey-300",
              )}
            >
              {t(`filters.${f}`)}
            </Link>
          ))}
        </nav>
        <form className="flex min-w-0 flex-1 gap-2" role="search">
          {filter !== "all" ? <input type="hidden" name="status" value={filter} /> : null}
          <label htmlFor="admin-ex-q" className="sr-only">
            {t("search")}
          </label>
          <input id="admin-ex-q" name="q" defaultValue={q} placeholder={t("search")} className="h-11 min-w-0 flex-1 rounded-full border border-wl-border bg-wl-surface px-4 text-base" />
        </form>
      </div>

      <p className="text-sm text-wl-ink-soft">{t("count", { count: rows.length })}</p>

      {rows.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-wl-grey-200 bg-wl-surface p-8 text-center text-wl-ink-soft">{t("empty")}</p>
      ) : (
        <ul className="wl-card divide-y divide-wl-border overflow-hidden rounded-3xl border border-wl-border bg-wl-surface">
          {rows.map((r) => {
            const type = r.listing?.waste_type as WasteType | undefined;
            const style = type ? WASTE_STREAM_STYLES[type] : null;
            const Icon = style?.icon;
            const status = r.done ? "completed" : (r.status as RequestStatus);
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
                <span aria-hidden className={cn("flex size-10 shrink-0 items-center justify-center rounded-2xl", style?.tint ?? "bg-wl-chrome-soft")}>
                  {Icon ? <Icon className={cn("size-5", style?.iconColor)} /> : null}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {r.listing ? (
                      <Link href={`/listings/${r.listing.id}`} className="hover:underline">
                        {r.listing.title}
                      </Link>
                    ) : (
                      "—"
                    )}
                    {type ? <span className="ml-2 text-xs font-normal text-wl-ink-muted">{tStreams(type)}</span> : null}
                  </p>
                  <p className="flex flex-wrap items-center gap-1.5 text-xs text-wl-ink-soft">
                    {r.provider ? (
                      <Link href={`/admin/users/${r.provider.id}`} className="font-medium text-wl-ink hover:underline">
                        {name(r.provider)}
                      </Link>
                    ) : null}
                    <ArrowRight aria-hidden className="size-3" />
                    {r.taker ? (
                      <Link href={`/admin/users/${r.taker.id}`} className="font-medium text-wl-ink hover:underline">
                        {name(r.taker)}
                      </Link>
                    ) : null}
                    <span>· {format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span>
                    {r.pickup && !r.done && r.pickup.status !== "cancelled" ? (
                      <span>· {t("pickupAt", { at: format.dateTime(new Date(r.pickup.scheduled_at), { dateStyle: "medium", timeStyle: "short" }) })}</span>
                    ) : null}
                    {r.done && r.pickup?.completed_at ? <span>· {t("completedAt", { at: format.dateTime(new Date(r.pickup.completed_at), { dateStyle: "medium" }) })}</span> : null}
                  </p>
                </div>
                {r.paid ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-wl-money-tint px-2.5 py-1 text-xs font-semibold text-wl-money">
                    <Banknote aria-hidden className="size-3.5" />
                    {format.number(Number(r.paid.amount), { style: "currency", currency: "BDT", maximumFractionDigits: 0 })}
                  </span>
                ) : null}
                <span className={cn("rounded-full border px-2.5 py-1 text-xs whitespace-nowrap", REQUEST_STATUS_STYLES[status])}>
                  {r.done ? t("completed") : tStatus(r.status as RequestStatus)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
