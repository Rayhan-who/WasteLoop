import type { Metadata } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  Flag,
  Handshake,
  Leaf,
  PackagePlus,
  Send,
  ShieldAlert,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { LiveRefresh } from "@/components/admin/live-refresh";
import { TrendChart } from "@/components/admin/trend-chart";
import { CountUp } from "@/components/motion/count-up";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import { LISTING_STATUSES, USER_ROLES, WASTE_TYPES, type ListingStatus, type UserRole, type WasteType } from "@/lib/domain";
import { detectAnomalies } from "@/lib/ml";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.mission"))("title") };
}

type Dash = {
  members: { total: number; new_7d: number; new_30d: number; suspended: number; deactivated: number; organisations: number; verified: number };
  roles: Partial<Record<UserRole, number>>;
  listings: Partial<Record<ListingStatus, number>>;
  exchanges: { requests: number; pending: number; active: number; completed: number; completed_7d: number; cancelled: number };
  impact: { kg: number; by_stream: Partial<Record<WasteType, number>> };
  money: { paid_total: number; paid_count: number; refunded_count: number };
  queues: { open_reports: number; reported_accounts: number; verifications: number; removals: number };
  signups_daily: { d: string; n: number }[];
  exchanges_weekly: { w: string; n: number }[];
  activity: { kind: "signup" | "listing" | "exchange" | "report" | "request"; at: string; label: string; sub?: string; ref: string }[];
  top_members: { id: string; name: string; kg: number }[];
  most_reported: { id: string; name: string; n: number }[];
};

const FEED: Record<Dash["activity"][number]["kind"], { icon: LucideIcon; tone: string; href: (ref: string) => string }> = {
  signup: { icon: UserPlus, tone: "bg-wl-lime-soft text-wl-lime-text", href: (r) => `/admin/users/${r}` },
  listing: { icon: PackagePlus, tone: "bg-wl-chrome-soft text-wl-ink", href: (r) => `/listings/${r}` },
  request: { icon: Send, tone: "bg-wl-chrome-soft text-wl-ink", href: () => "/admin/exchanges" },
  exchange: { icon: Handshake, tone: "bg-wl-success-tint text-wl-success", href: () => "/admin/exchanges?status=completed" },
  report: { icon: Flag, tone: "bg-wl-pending-tint text-wl-pending-text", href: () => "/admin/reports" },
};

function Panel({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <Reveal as="section" className={cn("wl-card flex flex-col rounded-3xl border border-wl-border bg-wl-surface p-5", className)}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        {action}
      </div>
      {children}
    </Reveal>
  );
}

function Bars({ rows }: { rows: { key: string; label: React.ReactNode; value: number; display: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.key} className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="flex min-w-0 items-center gap-2">{r.label}</span>
            <span className="font-semibold tabular-nums">{r.display}</span>
          </div>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-wl-chrome-soft">
            <div className="h-full rounded-full bg-wl-lime-mark transition-[width] duration-700" style={{ width: `${r.value > 0 ? Math.max(3, (r.value / max) * 100) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * FR-11.1 / FR-11.4 admin "mission control": live platform figures (refreshed
 * every 30 s), what needs attention now, trends, a live activity feed and
 * leaderboards. All numbers come from admin_dashboard() (migration 018),
 * which refuses non-admins.
 */
export default async function AdminMissionControl() {
  const [t, tRoles, tStatus, tStreams, format, supabase] = await Promise.all([
    getTranslations("admin.mission"),
    getTranslations("roles"),
    getTranslations("listingStatus"),
    getTranslations("streams"),
    getFormatter(),
    createClient(),
  ]);
  const { data, error } = await supabase.rpc("admin_dashboard");
  if (error || !data) {
    return <p className="rounded-2xl border border-wl-border bg-wl-surface p-6 text-wl-ink-soft">{t("unavailable")}</p>;
  }
  const d = data as unknown as Dash;
  const renderedAt = new Date().toISOString();
  const n = (v: number) => format.number(Number(v), { maximumFractionDigits: 0 });
  // FR-11.4 (deferred ML): anomaly detection. Null today; moderators work from user reports.
  const anomalies = await detectAnomalies({ since: new Date(Date.parse(renderedAt) - 7 * 86_400_000).toISOString() });

  const attention: { href: string; icon: LucideIcon; label: string; value: number; sub: string; hot: boolean }[] = [
    { href: "/admin/reports", icon: ShieldAlert, label: t("attention.reports"), value: d.queues.open_reports, sub: t("attention.reportsSub", { count: d.queues.reported_accounts }), hot: d.queues.open_reports > 0 },
    { href: "/admin/verifications", icon: BadgeCheck, label: t("attention.verifications"), value: d.queues.verifications, sub: t("attention.verificationsSub"), hot: d.queues.verifications > 0 },
    { href: "/admin/users#removals", icon: UserMinus, label: t("attention.removals"), value: d.queues.removals, sub: t("attention.removalsSub"), hot: d.queues.removals > 0 },
    { href: "/admin/users?filter=suspended", icon: AlertTriangle, label: t("attention.suspended"), value: d.members.suspended, sub: t("attention.suspendedSub"), hot: false },
  ];

  return (
    <div className="space-y-5">
      {/* ---- command header ---------------------------------------------- */}
      <section className="relative overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,#141414_0%,#1f1f1f_55%,#2a2a2a_100%)] p-6 text-wl-on-inverse shadow-[var(--shadow-lift)] md:p-8">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -top-24 right-[-4rem] size-80 animate-blob rounded-full bg-wl-lime/25 blur-3xl" />
          <div className="absolute -bottom-32 left-1/4 size-72 animate-blob rounded-full bg-wl-success/20 blur-3xl [animation-delay:-8s]" />
          <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.06)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_left,black,transparent_75%)]" />
        </div>
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-wl-on-inverse-dim">{format.dateTime(new Date(renderedAt), { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
            <h1 className="mt-1 text-4xl font-extrabold tracking-tight text-wl-on-inverse md:text-5xl">{t("title")}</h1>
            <p className="mt-1 max-w-xl text-wl-on-inverse-dim">{t("subtitle")}</p>
          </div>
          <LiveRefresh renderedAt={renderedAt} />
        </div>

        <dl className="relative mt-8 grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4">
          {[
            { icon: Users, label: t("kpi.members"), value: d.members.total, extra: t("kpi.newThisWeek", { count: d.members.new_7d }) },
            { icon: Handshake, label: t("kpi.exchanges"), value: d.exchanges.completed, extra: t("kpi.thisWeek", { count: d.exchanges.completed_7d }) },
            { icon: Leaf, label: t("kpi.kg"), value: Math.round(Number(d.impact.kg)), extra: t("kpi.kgUnit") },
            { icon: Banknote, label: t("kpi.money"), value: Math.round(Number(d.money.paid_total)), extra: t("kpi.payments", { count: d.money.paid_count }) },
          ].map(({ icon: Icon, label, value, extra }) => (
            <div key={label} className="border-l border-wl-on-inverse/15 pl-4">
              <dt className="flex items-center gap-1.5 text-xs tracking-wide text-wl-on-inverse-dim uppercase">
                <Icon aria-hidden className="size-3.5 text-wl-lime" />
                {label}
              </dt>
              <dd className="mt-1 font-display text-4xl font-extrabold tracking-tight">
                <CountUp value={value} />
              </dd>
              <dd className="text-xs text-wl-lime">{extra}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* ---- what needs attention ---------------------------------------- */}
      <Stagger as="section" label={t("attention.label")} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {attention.map(({ href, icon: Icon, label, value, sub, hot }) => (
          <StaggerItem key={href}>
            <Link
              href={href}
              className={cn(
                "wl-lift group relative flex h-full flex-col gap-3 overflow-hidden rounded-3xl border bg-wl-surface p-4",
                hot ? "border-wl-pending/50" : "border-wl-border",
              )}
            >
              <div className="flex items-center justify-between">
                <span className={cn("flex size-10 items-center justify-center rounded-2xl", hot ? "bg-wl-pending-tint text-wl-pending-text" : "bg-wl-chrome-soft text-wl-ink-soft")}>
                  <Icon aria-hidden className="size-5" />
                </span>
                {hot ? (
                  <span className="relative flex size-2.5">
                    <span aria-hidden className="absolute inline-flex size-full animate-ping rounded-full bg-wl-pending opacity-60" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-wl-pending" />
                  </span>
                ) : (
                  <ArrowUpRight aria-hidden className="size-4 text-wl-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                )}
              </div>
              <div>
                <p className={cn("font-display text-3xl font-extrabold", hot && "text-wl-pending-text")}>
                  <CountUp value={value} />
                </p>
                <p className="font-semibold">{label}</p>
                <p className="text-xs text-wl-ink-soft">{sub}</p>
              </div>
            </Link>
          </StaggerItem>
        ))}
      </Stagger>

      {anomalies && anomalies.value.length > 0 ? (
        <p className="rounded-2xl bg-wl-pending-tint p-3 text-sm text-wl-pending-text">{t("anomalies", { count: anomalies.value.length })}</p>
      ) : null}

      {/* ---- trends ------------------------------------------------------- */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title={t("charts.signups")} action={<span className="text-sm text-wl-ink-soft">{t("charts.signupsSub", { count: d.members.new_30d })}</span>}>
          <TrendChart kind="area" unit="signups" caption={t("charts.signupsCaption")} points={d.signups_daily.map((p) => ({ date: p.d, value: Number(p.n) }))} />
        </Panel>
        <Panel title={t("charts.exchanges")} action={<span className="text-sm text-wl-ink-soft">{t("charts.exchangesSub")}</span>}>
          <TrendChart kind="columns" unit="exchanges" caption={t("charts.exchangesCaption")} points={d.exchanges_weekly.map((p) => ({ date: p.w, value: Number(p.n) }))} />
        </Panel>
      </div>

      {/* ---- breakdowns --------------------------------------------------- */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title={t("breakdown.members")} action={<Link href="/admin/users" className="text-sm text-wl-ink-soft hover:text-wl-ink">{t("viewAll")}</Link>}>
          <Bars
            rows={USER_ROLES.map((r) => ({ key: r, label: tRoles(r), value: Number(d.roles[r] ?? 0), display: n(Number(d.roles[r] ?? 0)) }))}
          />
          <p className="mt-4 text-xs text-wl-ink-soft">{t("breakdown.orgs", { orgs: n(d.members.organisations), verified: n(d.members.verified) })}</p>
        </Panel>
        <Panel title={t("breakdown.exchanges")} action={<Link href="/admin/exchanges" className="text-sm text-wl-ink-soft hover:text-wl-ink">{t("viewAll")}</Link>}>
          <Bars
            rows={[
              { key: "pending", label: t("exchangeStates.pending"), value: d.exchanges.pending, display: n(d.exchanges.pending) },
              { key: "active", label: t("exchangeStates.active"), value: d.exchanges.active, display: n(d.exchanges.active) },
              { key: "completed", label: t("exchangeStates.completed"), value: d.exchanges.completed, display: n(d.exchanges.completed) },
              { key: "cancelled", label: t("exchangeStates.cancelled"), value: d.exchanges.cancelled, display: n(d.exchanges.cancelled) },
            ]}
          />
          <p className="mt-4 text-xs text-wl-ink-soft">{t("breakdown.requests", { count: d.exchanges.requests })}</p>
        </Panel>
        <Panel title={t("breakdown.listings")} action={<Link href="/admin/listings" className="text-sm text-wl-ink-soft hover:text-wl-ink">{t("viewAll")}</Link>}>
          <Bars
            rows={LISTING_STATUSES.filter((s) => s !== "draft").map((s) => ({ key: s, label: tStatus(s), value: Number(d.listings[s] ?? 0), display: n(Number(d.listings[s] ?? 0)) }))}
          />
        </Panel>
      </div>

      {/* ---- live feed + leaderboards ------------------------------------ */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title={t("feed.title")} action={<span className="text-xs text-wl-ink-muted">{t("feed.sub")}</span>}>
          {d.activity.length === 0 ? (
            <p className="text-sm text-wl-ink-soft">{t("feed.empty")}</p>
          ) : (
            <ol className="relative space-y-1 before:absolute before:top-2 before:bottom-2 before:left-[1.2rem] before:w-px before:bg-wl-border">
              {d.activity.map((e, i) => {
                const meta = FEED[e.kind];
                const Icon = meta.icon;
                return (
                  <li key={`${e.kind}-${e.ref}-${i}`}>
                    <Link href={meta.href(e.ref)} className="relative flex items-start gap-3 rounded-2xl p-1.5 hover:bg-wl-chrome-soft/60">
                      <span aria-hidden className={cn("relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full ring-4 ring-wl-surface", meta.tone)}>
                        <Icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm">
                          <span className="font-semibold">{t(`feed.kinds.${e.kind}`)}</span>{" "}
                          <span className="text-wl-ink-soft">{e.kind === "report" ? t(`feed.reportReason`, { reason: e.label }) : e.label}</span>
                        </span>
                        <span className="block text-xs text-wl-ink-muted">
                          {format.relativeTime(new Date(e.at), new Date(renderedAt))}
                          {e.sub && e.kind !== "report" ? ` · ${e.sub}` : ""}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <div className="space-y-5">
          <Panel title={t("reported.title")} action={<Link href="/admin/reports" className="text-sm text-wl-ink-soft hover:text-wl-ink">{t("viewAll")}</Link>}>
            {d.most_reported.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-wl-ink-soft">
                <BadgeCheck aria-hidden className="size-4 text-wl-success" />
                {t("reported.none")}
              </p>
            ) : (
              <ul className="space-y-2">
                {d.most_reported.map((m) => (
                  <li key={m.id}>
                    <Link href={`/admin/users/${m.id}`} className="flex items-center gap-3 rounded-2xl border border-wl-border p-2.5 hover:border-wl-pending/50">
                      <span aria-hidden className="flex size-9 items-center justify-center rounded-full bg-wl-pending-tint text-wl-pending-text">
                        <Flag className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{m.name}</span>
                      <span className="rounded-full bg-wl-pending-tint px-2.5 py-0.5 text-xs font-semibold text-wl-pending-text">{t("reported.count", { count: m.n })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title={t("top.title")}>
            {d.top_members.length === 0 ? (
              <p className="text-sm text-wl-ink-soft">{t("top.none")}</p>
            ) : (
              <ol className="space-y-2">
                {d.top_members.map((m, i) => (
                  <li key={m.id}>
                    <Link href={`/admin/users/${m.id}`} className="flex items-center gap-3 rounded-2xl p-1.5 hover:bg-wl-chrome-soft/60">
                      <span
                        aria-hidden
                        className={cn(
                          "flex size-9 items-center justify-center rounded-full font-display text-sm font-bold",
                          i === 0 ? "bg-wl-lime text-wl-on-lime" : "bg-wl-chrome-soft text-wl-ink",
                        )}
                      >
                        {i === 0 ? <Trophy className="size-4" /> : i + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{m.name}</span>
                      <span className="text-sm text-wl-ink-soft tabular-nums">{t("top.kg", { kg: n(Number(m.kg)) })}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          <Panel title={t("streams.title")}>
            <Bars
              rows={WASTE_TYPES.map((w) => {
                const style = WASTE_STREAM_STYLES[w];
                const Icon = style.icon;
                const kg = Number(d.impact.by_stream[w] ?? 0);
                return {
                  key: w,
                  label: (
                    <>
                      <Icon aria-hidden className={cn("size-4 shrink-0", style.iconColor)} />
                      <span className="truncate">{tStreams(w)}</span>
                    </>
                  ),
                  value: kg,
                  display: t("top.kg", { kg: n(kg) }),
                };
              })}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}
