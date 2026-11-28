import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Bell,
  CalendarDays,
  Cloud,
  Handshake,
  Inbox,
  Leaf,
  PackageOpen,
  PackagePlus,
  Send,
  Store,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { EcoQuiz } from "@/components/dashboard/eco-quiz";
import { CountUp } from "@/components/motion/count-up";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { MonthlyArea } from "@/components/dashboard/monthly-area";
import { WasteDonut } from "@/components/dashboard/waste-donut";
import { WalletCard } from "@/components/wallet/wallet-card";
import { Notice } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { REQUEST_STATUS_STYLES } from "@/lib/design/status";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import { WASTE_TYPES, type QuantityUnit, type RequestStatus, type WasteType } from "@/lib/domain";
import { toKg } from "@/lib/impact/conversion";
import { co2eAvoided } from "@/lib/impact/resources";
import { getLatestListings } from "@/lib/listings/queries";
import { forecastSupplyDemand } from "@/lib/ml";
import { isLinkReady } from "@/lib/nav";
import { renderNotification } from "@/lib/notifications/render";
import { getCurrentProfile } from "@/lib/profile";
import { LOGIN_PATH } from "@/lib/routes";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("home") };
}

function KpiCard({
  icon: Icon,
  label,
  value,
  note,
  trend,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  note: string;
  trend?: "up" | "attention" | "flat";
}) {
  return (
    <div className="wl-lift flex h-full flex-col justify-between gap-4 rounded-3xl border border-wl-border bg-wl-surface p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-wl-ink-soft">{label}</p>
        <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-wl-lime-soft text-wl-lime-text">
          <Icon className="size-4" />
        </span>
      </div>
      <div className="space-y-1">
        <p className="font-display text-2xl font-bold tracking-tight xl:text-3xl">{value}</p>
        <p
          className={cn(
            "flex items-center gap-1 text-xs",
            trend === "up" ? "text-wl-lime-text" : trend === "attention" ? "text-wl-pending-text" : "text-wl-ink-muted",
          )}
        >
          {trend === "up" ? <TrendingUp aria-hidden className="size-3.5" /> : null}
          {note}
        </p>
      </div>
    </div>
  );
}

function Card({ title, action, children, className }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Reveal as="section" className={cn("wl-card flex flex-col rounded-3xl border border-wl-border bg-wl-surface p-5", className)}>
      {title ? (
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </Reveal>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/**
 * Role-aware home, laid out as a dashboard (product owner's reference
 * design): KPI cards, waste by category, kg per month, recent exchanges, a
 * call to action, and a side panel with notifications, new listings and
 * the people you exchange with. Follows the light / dark setting; the lime
 * accent tokens are contrast-checked in globals.css. All reads are the
 * user's own rows under RLS.
 */
export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const profile = await getCurrentProfile();
  if (!profile) redirect(LOGIN_PATH);

  const [t, tStreams, tStatus, tAll, format, params, supabase] = await Promise.all([
    getTranslations("dashboard"),
    getTranslations("streams"),
    getTranslations("requestStatus"),
    getTranslations(),
    getFormatter(),
    searchParams,
    createClient(),
  ]);
  const isProvider = profile.roles.includes("provider");

  const [activeListings, pendingIncoming, impact, exchanges, notifications, latest, wallet, community] = await Promise.all([
    isProvider
      ? supabase.from("listings").select("id", { count: "exact", head: true }).eq("provider_id", profile.id).in("status", ["available", "reserved"])
      : null,
    isProvider
      ? supabase
          .from("requests")
          .select("id, listings!inner(provider_id)", {
            count: "exact",
            head: true,
          })
          .eq("listings.provider_id", profile.id)
          .eq("status", "pending")
      : null,
    supabase.from("impact_records").select("waste_type, quantity_kg, diverted_at").eq("user_id", profile.id).limit(5000),
    supabase.rpc("my_requests", {}),
    supabase
      .from("notifications")
      .select("id, type, title, body, params, link_url, read_at, created_at")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(4),
    getLatestListings(4),
    supabase.rpc("my_wallet_balance"),
    // Optional: omitted on failure (§4.3).
    supabase.rpc("public_impact_stats").then((r) => r.data?.[0] ?? null),
  ]);
  // FR-4.6 (deferred ML): supply/demand forecast for providers. Null today, so nothing is shown.
  const forecast = isProvider
    ? await forecastSupplyDemand({
        userId: profile.id,
        area: profile.general_location,
      })
    : null;

  // ---- impact figures ---------------------------------------------------
  const now = new Date();
  const monthKey = (d: Date) => `${d.getUTCFullYear()}-${d.getUTCMonth()}`;
  const rows = impact.data ?? [];
  const totalKg = rows.reduce((s, r) => s + Number(r.quantity_kg), 0);
  const thisMonthKg = rows.filter((r) => monthKey(new Date(r.diverted_at)) === monthKey(now)).reduce((s, r) => s + Number(r.quantity_kg), 0);
  const byStream = WASTE_TYPES.map((type) => ({
    type,
    kg: rows.filter((r) => r.waste_type === type).reduce((s, r) => s + Number(r.quantity_kg), 0),
  })).filter((s) => s.kg > 0);
  const co2 = byStream.reduce((s, b) => s + co2eAvoided(b.type, b.kg), 0);
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)));
  const monthly = months.map((m) => ({
    month: m.toISOString(),
    kg: rows.filter((r) => monthKey(new Date(r.diverted_at)) === monthKey(m)).reduce((s, r) => s + Number(r.quantity_kg), 0),
  }));

  // ---- exchanges --------------------------------------------------------
  const mine = [...(exchanges.data ?? [])].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const completed = mine.filter((r) => r.pickup_status === "completed");
  const completedThisMonth = completed.filter((r) => r.completed_at && monthKey(new Date(r.completed_at)) === monthKey(now)).length;
  const openRequests = mine.filter(
    (r) => r.side === "outgoing" && (r.request_status === "pending" || (r.request_status === "accepted" && r.pickup_status !== "completed")),
  ).length;
  const recent = mine.slice(0, 5);
  const people = [
    ...new Map(
      mine
        .filter((r) => r.counterpart_id && r.request_status === "accepted")
        .map((r) => [
          r.counterpart_id as string,
          {
            id: r.counterpart_id as string,
            name: r.counterpart_name ?? "—",
            verified: Boolean(r.counterpart_verified),
            side: r.side,
          },
        ]),
    ).values(),
  ].slice(0, 5);

  const pending = pendingIncoming?.count ?? 0;
  const kg = (v: number) => format.number(v, { maximumFractionDigits: v < 10 ? 1 : 0 });
  const name = profile.org_name ?? profile.display_name;

  const notes = (notifications.data ?? []).map((n) => {
    const { title } = renderNotification(
      tAll as unknown as Parameters<typeof renderNotification>[0],
      n,
      (iso) =>
        format.dateTime(new Date(iso), {
          dateStyle: "medium",
          timeStyle: "short",
        }),
      (s) => (tStreams.has(s as "edible_food") ? tStreams(s as "edible_food") : s),
    );
    return {
      id: n.id,
      title,
      unread: !n.read_at,
      when: format.relativeTime(new Date(n.created_at), now),
      href: n.link_url && isLinkReady(n.link_url) ? n.link_url : null,
    };
  });

  const statusOf = (r: (typeof mine)[number]): { label: string; style: string } =>
    r.pickup_status === "completed"
      ? {
          label: t("recent.completed"),
          style: "border-transparent bg-wl-lime-soft text-wl-lime-text",
        }
      : {
          label: tStatus(r.request_status as RequestStatus),
          style: REQUEST_STATUS_STYLES[r.request_status as RequestStatus],
        };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 md:px-8">
      {/* ---- header --------------------------------------------------------- */}
      <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-wl-ink-soft">{t("helloName", { name })}</p>
          <h1 className="font-display text-4xl font-extrabold tracking-tight">{t("overview")}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-11 items-center gap-2 rounded-full border border-wl-border bg-wl-surface px-4 text-sm text-wl-ink-soft">
            <CalendarDays aria-hidden className="size-4" />
            {format.dateTime(now, {
              weekday: "short",
              day: "numeric",
              month: "long",
            })}
          </span>
          <Button asChild size="lg" className="h-11 rounded-full bg-wl-lime px-5 text-wl-on-lime hover:bg-wl-lime/90">
            {isProvider ? (
              <Link href="/listings/new">
                <PackagePlus aria-hidden className="size-4" />
                {t("postSurplus")}
              </Link>
            ) : (
              <Link href="/marketplace">
                {t("openMarketplace")}
                <ArrowRight aria-hidden className="size-4" />
              </Link>
            )}
          </Button>
        </div>
      </header>

      <div className="mb-5 space-y-3 empty:hidden">
        {params.reactivated === "1" ? <Notice tone="success">{t("reactivated")}</Notice> : null}
        {profile.roles.length === 0 ? (
          <Notice>
            {t("noRoles")}{" "}
            <Link href="/settings" className="underline underline-offset-4">
              {t("goToSettings")}
            </Link>
          </Notice>
        ) : !profile.general_location ? (
          <Notice>
            {t("completeProfile")}{" "}
            <Link href="/settings#settings-area" className="underline underline-offset-4">
              {t("goToSettings")}
            </Link>
          </Notice>
        ) : null}
        {forecast ? (
          <Notice>
            <TrendingUp aria-hidden className="mr-1 inline size-4" />
            {t(`forecast.${forecast.value.trend}`, {
              stream: tStreams(forecast.value.stream),
            })}{" "}
            {forecast.explanation}
          </Notice>
        ) : null}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        {/* ---- main column -------------------------------------------------- */}
        <div className="min-w-0 space-y-5">
          <Stagger as="section" label={t("statsLabel")} className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StaggerItem>
              <KpiCard
                icon={Leaf}
                label={t("kpi.kg")}
                value={
                  <>
                    <CountUp value={totalKg} /> <span className="text-base font-semibold text-wl-ink-soft">{t("kpi.kgUnit")}</span>
                  </>
                }
                note={thisMonthKg > 0 ? t("kpi.kgThisMonth", { kg: kg(thisMonthKg) }) : t("kpi.nothingThisMonth")}
                trend={thisMonthKg > 0 ? "up" : "flat"}
              />
            </StaggerItem>
            <StaggerItem>
              <KpiCard
                icon={Handshake}
                label={t("kpi.exchanges")}
                value={<CountUp value={completed.length} />}
                note={completedThisMonth > 0 ? t("kpi.exchangesThisMonth", { count: completedThisMonth }) : t("kpi.nothingThisMonth")}
                trend={completedThisMonth > 0 ? "up" : "flat"}
              />
            </StaggerItem>
            <StaggerItem>
              {isProvider ? (
                <Link href="/my-listings" className="rounded-3xl">
                  <KpiCard
                    icon={PackageOpen}
                    label={t("kpi.live")}
                    value={<CountUp value={activeListings?.count ?? 0} />}
                    note={pending > 0 ? t("kpi.waiting", { count: pending }) : t("kpi.noneWaiting")}
                    trend={pending > 0 ? "attention" : "flat"}
                  />
                </Link>
              ) : (
                <Link href="/requests?tab=outgoing" className="rounded-3xl">
                  <KpiCard icon={Send} label={t("kpi.open")} value={<CountUp value={openRequests} />} note={t("kpi.openNote")} />
                </Link>
              )}
            </StaggerItem>
            <StaggerItem>
              <KpiCard
                icon={Cloud}
                label={t("kpi.co2")}
                value={
                  <>
                    <CountUp value={co2} /> <span className="text-base font-semibold text-wl-ink-soft">{t("kpi.kgUnit")}</span>
                  </>
                }
                note={t("kpi.co2Note")}
              />
            </StaggerItem>
          </Stagger>

          {/* Wallet: here on phones and tablets, in the side panel on wide screens. */}
          <WalletCard balance={Number(wallet.data ?? 0)} idPrefix="wallet-main" className="xl:hidden" />

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Card
              title={t("donut.title")}
              action={
                <Link href="/impact" className="inline-flex min-h-11 items-center gap-1 text-sm text-wl-ink-soft hover:text-wl-ink">
                  {t("details")}
                  <ArrowUpRight aria-hidden className="size-4" />
                </Link>
              }
            >
              <div className="flex flex-1 items-center">
                <WasteDonut data={byStream} />
              </div>
            </Card>

            <div className="grid gap-5">
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-3xl border border-wl-border bg-wl-surface p-4">
                  <p className="flex items-center gap-1.5 text-xs text-wl-ink-soft">
                    <Store aria-hidden className="size-3.5" />
                    {t("community.active")}
                  </p>
                  <p className="mt-2 text-2xl font-medium">{format.number(Number(community?.active_listings ?? 0))}</p>
                </div>
                <div className="rounded-3xl border border-wl-border bg-wl-surface p-4">
                  <p className="flex items-center gap-1.5 text-xs text-wl-ink-soft">
                    <Handshake aria-hidden className="size-3.5" />
                    {t("community.completed")}
                  </p>
                  <p className="mt-2 text-2xl font-medium">{format.number(Number(community?.completed_exchanges ?? 0))}</p>
                </div>
              </div>
              <Card title={t("monthly.title")} className="pb-3">
                <p className="-mt-3 mb-2 text-sm text-wl-ink-soft">
                  {t("monthly.subtitle", {
                    kg: kg(monthly.reduce((s, m) => s + m.kg, 0)),
                  })}
                </p>
                <MonthlyArea points={monthly} />
              </Card>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Card
              title={t("recent.title")}
              action={
                <Link href="/requests" className="inline-flex min-h-11 items-center gap-1 text-sm text-wl-ink-soft hover:text-wl-ink">
                  {t("viewAll")}
                  <ArrowUpRight aria-hidden className="size-4" />
                </Link>
              }
            >
              {recent.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-wl-grey-200 p-6 text-center text-sm text-wl-ink-soft">{t("recent.empty")}</p>
              ) : (
                <div className="-mx-2 overflow-x-auto">
                  <table className="w-full min-w-[22rem] text-sm">
                    <thead>
                      <tr className="text-left text-xs text-wl-ink-muted">
                        <th scope="col" className="px-2 pb-2 font-normal">
                          {t("recent.who")}
                        </th>
                        <th scope="col" className="px-2 pb-2 text-right font-normal">
                          {t("recent.amount")}
                        </th>
                        <th scope="col" className="px-2 pb-2 text-right font-normal">
                          {t("recent.status")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.map((r) => {
                        const type = r.waste_type as WasteType;
                        const style = WASTE_STREAM_STYLES[type];
                        const Icon = style.icon;
                        const status = statusOf(r);
                        return (
                          <tr key={r.request_id} className="border-t border-wl-border">
                            <td className="max-w-0 px-2 py-2.5 w-full">
                              <Link href={`/requests/${r.request_id}`} className="group flex items-center gap-2.5">
                                <span
                                  aria-hidden
                                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-wl-chrome-soft text-xs font-medium"
                                >
                                  {initials(r.counterpart_name ?? "?")}
                                </span>
                                <span className="min-w-0">
                                  <span className="block truncate font-medium group-hover:underline">{r.counterpart_name ?? "—"}</span>
                                  <span className="flex items-center gap-1 text-xs text-wl-ink-muted">
                                    <Icon aria-hidden className={cn("size-3.5 shrink-0", style.iconColor)} />
                                    <span className="truncate">{r.listing_title}</span>
                                  </span>
                                </span>
                              </Link>
                            </td>
                            <td className="px-2 py-2.5 text-right whitespace-nowrap">
                              {t("recent.kg", {
                                kg: kg(toKg(Number(r.quantity_value ?? 0), r.quantity_unit as QuantityUnit, type)),
                              })}
                            </td>
                            <td className="px-2 py-2.5 text-right">
                              <span className={cn("inline-block rounded-full border px-2 py-0.5 text-xs whitespace-nowrap", status.style)}>{status.label}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <section className="relative flex flex-col justify-between gap-6 overflow-hidden rounded-3xl bg-wl-lime p-6 text-wl-on-lime">
              <span aria-hidden className="absolute -top-16 -right-16 size-48 rounded-full bg-wl-on-lime/10" />
              <div className="relative space-y-2">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-wl-on-lime/10 px-3 py-1 text-xs font-medium">
                  <Leaf aria-hidden className="size-3.5" />
                  {t("cta.badge")}
                </p>
                <p className="text-4xl font-medium tracking-tight">{t("cta.kg", { kg: kg(Number(community?.kg_diverted ?? 0)) })}</p>
                <p className="text-sm opacity-80">{t("cta.kgNote")}</p>
              </div>
              <div className="relative space-y-3">
                <p className="text-sm">{isProvider ? t("cta.providerBody") : t("cta.takerBody")}</p>
                <Button asChild className="h-11 w-full rounded-full bg-wl-on-lime text-wl-lime hover:bg-wl-on-lime/90">
                  <Link href={isProvider ? "/listings/new" : "/marketplace"}>
                    {isProvider ? t("postSurplus") : t("openMarketplace")}
                    <ArrowRight aria-hidden className="size-4" />
                  </Link>
                </Button>
              </div>
            </section>
          </div>

          <EcoQuiz dayIndex={Math.floor(now.getTime() / 86_400_000)} />
        </div>

        {/* ---- side panel ----------------------------------------------------- */}
        <div className="space-y-5 xl:self-start">
          <WalletCard balance={Number(wallet.data ?? 0)} idPrefix="wallet-rail" className="hidden xl:block" />
          <aside aria-label={t("rail.label")} className="space-y-6 rounded-3xl border border-wl-border bg-wl-surface p-5">
            <section aria-labelledby="rail-notes" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 id="rail-notes" className="font-medium">
                  {t("rail.notifications")}
                </h2>
                <Link href="/notifications" className="text-xs text-wl-ink-soft hover:text-wl-ink">
                  {t("viewAll")}
                </Link>
              </div>
              {notes.length === 0 ? (
                <p className="text-sm text-wl-ink-soft">{t("rail.noNotifications")}</p>
              ) : (
                <ul className="space-y-3">
                  {notes.map((n) => {
                    const inner = (
                      <span className="flex items-start gap-3">
                        <span
                          aria-hidden
                          className={cn(
                            "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full",
                            n.unread ? "bg-wl-lime-soft text-wl-lime-text" : "bg-wl-chrome-soft text-wl-ink-soft",
                          )}
                        >
                          <Bell className="size-4" />
                        </span>
                        <span className="min-w-0">
                          <span className={cn("line-clamp-2 text-sm", n.unread && "font-medium")}>{n.title}</span>
                          <span className="block text-xs text-wl-ink-muted">{n.when}</span>
                        </span>
                      </span>
                    );
                    return (
                      <li key={n.id}>
                        {n.href ? (
                          <Link href={n.href} className="block rounded-xl hover:bg-wl-chrome-soft/60">
                            {inner}
                          </Link>
                        ) : (
                          inner
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="rail-new" className="space-y-3 border-t border-wl-border pt-5">
              <div className="flex items-center justify-between">
                <h2 id="rail-new" className="font-medium">
                  {t("rail.newListings")}
                </h2>
                <Link href="/marketplace" className="text-xs text-wl-ink-soft hover:text-wl-ink">
                  {t("viewAll")}
                </Link>
              </div>
              {latest.length === 0 ? (
                <p className="text-sm text-wl-ink-soft">{t("nothingNew")}</p>
              ) : (
                <ul className="space-y-3">
                  {latest.map((l) => {
                    const style = WASTE_STREAM_STYLES[l.waste_type as WasteType];
                    const Icon = style.icon;
                    return (
                      <li key={l.id}>
                        <Link href={`/listings/${l.id}`} className="flex items-start gap-3 rounded-xl hover:bg-wl-chrome-soft/60">
                          <span aria-hidden className={cn("mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full", style.tint)}>
                            <Icon className={cn("size-4", style.iconColor)} />
                          </span>
                          <span className="min-w-0">
                            <span className="line-clamp-1 text-sm">{l.title}</span>
                            <span className="block text-xs text-wl-ink-muted">
                              {tStreams(l.waste_type as WasteType)}
                              {l.pickup_area_label ? ` · ${l.pickup_area_label}` : ""}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section aria-labelledby="rail-people" className="space-y-3 border-t border-wl-border pt-5">
              <h2 id="rail-people" className="font-medium">
                {t("rail.people")}
              </h2>
              {people.length === 0 ? (
                <p className="text-sm text-wl-ink-soft">{t("rail.noPeople")}</p>
              ) : (
                <ul className="space-y-2">
                  {people.map((p) => (
                    <li key={p.id}>
                      <Link href={`/users/${p.id}`} className="flex items-center gap-3 rounded-xl p-1 hover:bg-wl-chrome-soft/60">
                        <span
                          aria-hidden
                          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-wl-lime-soft text-xs font-medium text-wl-lime-text"
                        >
                          {initials(p.name)}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                        {p.verified ? <BadgeCheck aria-label={t("rail.verified")} className="size-4 shrink-0 text-wl-lime-text" /> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {isProvider && pending > 0 ? (
              <Link href="/requests" className="flex items-center gap-3 rounded-2xl bg-wl-pending-tint p-3 text-sm text-wl-pending-text hover:opacity-90">
                <Inbox aria-hidden className="size-5 shrink-0" />
                {t("kpi.waiting", { count: pending })}
              </Link>
            ) : null}
          </aside>
        </div>
      </div>
    </div>
  );
}
