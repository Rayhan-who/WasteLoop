import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BadgeCheck, Flag, Handshake, Leaf, Mail, MapPin, Package, Phone, ShieldCheck, Star, Wallet } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { AdminAction } from "@/components/admin/admin-action";
import { CountUp } from "@/components/motion/count-up";
import { Reveal } from "@/components/motion/reveal";
import { StreamChip } from "@/components/listings/stream-chip";
import { deleteUserAction, handleReportAction, removeListingAction, setSuspendedAction } from "@/lib/actions/admin";
import { LISTING_STATUS_STYLES, REQUEST_STATUS_STYLES } from "@/lib/design/status";
import type { ListingStatus, RequestStatus, UserRole, VerificationStatus, WasteType } from "@/lib/domain";
import type { ReportReason } from "@/lib/report-reasons";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("admin.member"))("title") };
}

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <Reveal as="section" className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-bold">
        {title}
        {count !== undefined ? <span className="rounded-full bg-wl-chrome-soft px-2 py-0.5 text-xs font-semibold text-wl-ink-soft">{count}</span> : null}
      </h2>
      {children}
    </Reveal>
  );
}

/**
 * FR-11.2 one member, everything an admin needs: profile, roles,
 * verification, wallet, activity, reports against them (or their listings)
 * and reports they filed, their listings and exchanges, and the admin
 * history about them, with suspend / delete / report actions in place.
 * Private chat messages are never shown.
 */
export default async function AdminMemberPage({ params }: PageProps<"/admin/users/[id]">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [t, tUsers, tRoles, tVer, tLStatus, tRStatus, tReasons, tReports, format, supabase, me] = await Promise.all([
    getTranslations("admin.member"),
    getTranslations("admin.users"),
    getTranslations("roles"),
    getTranslations("verificationStatus"),
    getTranslations("listingStatus"),
    getTranslations("requestStatus"),
    getTranslations("report.reasons"),
    getTranslations("admin.reports"),
    getFormatter(),
    createClient(),
    getCurrentUser(),
  ]);

  const { data: person } = await supabase
    .from("profiles")
    .select("id, display_name, org_name, email, phone, bio, general_location, created_at, is_suspended, deactivated_at, user_roles(role)")
    .eq("id", id)
    .maybeSingle();
  if (!person) notFound();

  const [{ data: org }, { data: wallet }, { data: listings }, { data: asTaker }, { data: impact }, { data: reviews }, { data: filed }, { data: history }] = await Promise.all([
    supabase.from("organisations").select("legal_name, verification_status").eq("owner_id", id).maybeSingle(),
    supabase.from("wallet_entries").select("amount").eq("user_id", id),
    supabase.from("listings").select("id, title, status, waste_type, created_at").eq("provider_id", id).order("created_at", { ascending: false }).limit(100),
    supabase
      .from("requests")
      .select("id, status, created_at, listing:listings!requests_listing_id_fkey(id, title), pickups(status)")
      .eq("taker_id", id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("impact_records").select("quantity_kg").eq("user_id", id),
    supabase.from("reviews").select("rating").eq("reviewee_id", id),
    supabase.from("reports").select("id, target_type, reason, status, created_at").eq("reporter_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("admin_audit_log").select("id, action, detail, created_at, actor:profiles!admin_audit_log_actor_id_fkey(display_name)").eq("target_id", id).order("created_at", { ascending: false }).limit(20),
  ]);

  const listingIds = (listings ?? []).map((l) => l.id);
  const [{ data: incoming }, { data: reportsAgainstUser }, { data: reportsAgainstListings }] = await Promise.all([
    listingIds.length
      ? supabase
          .from("requests")
          .select("id, status, created_at, listing:listings!requests_listing_id_fkey(id, title), taker:profiles!requests_taker_id_fkey(id, display_name, org_name), pickups(status)")
          .in("listing_id", listingIds)
          .order("created_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] as never[] }),
    supabase
      .from("reports")
      .select("id, target_type, target_id, reason, detail, status, created_at, reporter:profiles!reports_reporter_id_fkey(id, display_name)")
      .eq("target_type", "user")
      .eq("target_id", id),
    listingIds.length
      ? supabase
          .from("reports")
          .select("id, target_type, target_id, reason, detail, status, created_at, reporter:profiles!reports_reporter_id_fkey(id, display_name)")
          .eq("target_type", "listing")
          .in("target_id", listingIds)
      : Promise.resolve({ data: [] as never[] }),
  ]);

  const roles = (person.user_roles ?? []).map((r) => r.role as UserRole | "admin");
  const isAdmin = roles.includes("admin");
  const canAct = person.id !== me?.id && !isAdmin;
  const name = person.org_name ?? person.display_name;
  const balance = (wallet ?? []).reduce((s, w) => s + Number(w.amount), 0);
  const kg = (impact ?? []).reduce((s, w) => s + Number(w.quantity_kg), 0);
  const rating = (reviews ?? []).length ? (reviews ?? []).reduce((s, r) => s + r.rating, 0) / (reviews ?? []).length : null;
  const isDone = (r: { pickups: unknown }) => {
    const p = r.pickups as { status: string } | { status: string }[] | null;
    return (Array.isArray(p) ? p[0] : p)?.status === "completed";
  };
  const exchanges = [
    ...(incoming ?? []).map((r) => ({ ...r, side: "provider" as const })),
    ...(asTaker ?? []).map((r) => ({ ...r, side: "taker" as const })),
  ].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const completed = exchanges.filter(isDone).length;
  const listingTitle = new Map((listings ?? []).map((l) => [l.id, l.title]));
  const reports = [...(reportsAgainstUser ?? []), ...(reportsAgainstListings ?? [])].sort((a, b) =>
    a.status === b.status ? b.created_at.localeCompare(a.created_at) : a.status === "open" ? -1 : 1,
  );
  const openReports = reports.filter((r) => r.status === "open").length;
  const money = (v: number) => format.number(v, { style: "currency", currency: "BDT", maximumFractionDigits: 0 });
  const date = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });

  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="inline-flex min-h-11 items-center gap-2 text-sm text-wl-ink-soft hover:text-wl-ink">
        <ArrowLeft aria-hidden className="size-4" />
        {t("back")}
      </Link>

      {/* ---- identity ------------------------------------------------------ */}
      <section className="relative overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,#141414_0%,#1f1f1f_55%,#2a2a2a_100%)] p-6 text-wl-on-inverse shadow-[var(--shadow-lift)] md:p-8">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 animate-blob rounded-full bg-wl-lime/20 blur-3xl" />
        <div className="relative flex flex-wrap items-start gap-5">
          <span aria-hidden className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-wl-lime font-display text-2xl font-extrabold text-wl-on-lime">
            {isAdmin ? <ShieldCheck className="size-7" /> : name.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <h1 className="flex flex-wrap items-center gap-2 text-3xl font-extrabold tracking-tight text-wl-on-inverse">
              {name}
              {org?.verification_status === "approved" ? <BadgeCheck aria-label={tVer("approved")} className="size-6 text-wl-lime" /> : null}
            </h1>
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-wl-on-inverse-dim">
              <span className="inline-flex items-center gap-1.5">
                <Mail aria-hidden className="size-4" />
                {person.email}
              </span>
              {person.phone ? (
                <span className="inline-flex items-center gap-1.5">
                  <Phone aria-hidden className="size-4" />
                  {person.phone}
                </span>
              ) : null}
              {person.general_location ? (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin aria-hidden className="size-4" />
                  {person.general_location}
                </span>
              ) : null}
            </p>
            <p className="flex flex-wrap gap-1.5">
              {roles.map((r) => (
                <span key={r} className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", r === "admin" ? "bg-wl-lime text-wl-on-lime" : "bg-wl-on-inverse/10 text-wl-on-inverse")}>
                  {tRoles(r)}
                </span>
              ))}
              {org ? <span className="rounded-full border border-wl-on-inverse/20 px-2.5 py-0.5 text-xs">{tVer(org.verification_status as VerificationStatus)}</span> : null}
              {person.is_suspended ? <span className="rounded-full bg-wl-danger px-2.5 py-0.5 text-xs font-semibold text-wl-inverse">{tUsers("suspendedBadge")}</span> : null}
              {person.deactivated_at ? <span className="rounded-full border border-wl-on-inverse/20 px-2.5 py-0.5 text-xs">{tUsers("deactivatedBadge")}</span> : null}
            </p>
            <p className="text-xs text-wl-on-inverse-dim">
              {tUsers("joined", { date: date(person.created_at) })} · <Link href={`/users/${person.id}`} className="underline underline-offset-4">{t("publicProfile")}</Link>
            </p>
          </div>
          {canAct ? (
            <div className="flex flex-wrap gap-2 rounded-2xl bg-wl-surface p-2">
              {person.is_suspended ? (
                <AdminAction label={tUsers("unsuspend")} title={tUsers("unsuspendTitle")} confirmLabel={tUsers("unsuspend")} note="optional" action={setSuspendedAction.bind(null, person.id, false)} />
              ) : (
                <AdminAction
                  label={tUsers("suspend")}
                  title={tUsers("suspendTitle", { name })}
                  body={tUsers("suspendBody")}
                  confirmLabel={tUsers("suspend")}
                  note="required"
                  tone="danger"
                  action={setSuspendedAction.bind(null, person.id, true)}
                />
              )}
              <AdminAction
                label={tUsers("delete")}
                title={tUsers("deleteTitle", { name })}
                body={tUsers("deleteBody")}
                confirmLabel={tUsers("delete")}
                note="required"
                tone="danger"
                confirmWord="DELETE"
                action={deleteUserAction.bind(null, person.id)}
              />
            </div>
          ) : null}
        </div>
        {person.bio ? <p className="relative mt-4 max-w-3xl text-sm text-wl-on-inverse-dim">{person.bio}</p> : null}
      </section>

      {/* ---- numbers ------------------------------------------------------- */}
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { icon: Flag, label: t("stats.openReports"), value: <CountUp value={openReports} />, hot: openReports > 0 },
          { icon: Package, label: t("stats.listings"), value: <CountUp value={(listings ?? []).length} /> },
          { icon: Handshake, label: t("stats.exchanges"), value: <CountUp value={completed} /> },
          { icon: Leaf, label: t("stats.kg"), value: <><CountUp value={Math.round(kg)} /> <span className="text-sm font-semibold text-wl-ink-soft">kg</span></> },
          { icon: Wallet, label: t("stats.wallet"), value: money(balance) },
        ].map(({ icon: Icon, label, value, hot }) => (
          <div key={label} className={cn("wl-card rounded-3xl border bg-wl-surface p-4", hot ? "border-wl-pending/50" : "border-wl-border")}>
            <dt className="flex items-center gap-1.5 text-xs text-wl-ink-soft">
              <Icon aria-hidden className={cn("size-3.5", hot && "text-wl-pending-text")} />
              {label}
            </dt>
            <dd className={cn("mt-1 font-display text-2xl font-extrabold", hot && "text-wl-pending-text")}>{value}</dd>
          </div>
        ))}
      </dl>
      {rating !== null ? (
        <p className="flex items-center gap-1.5 text-sm text-wl-ink-soft">
          <Star aria-hidden className="size-4 fill-wl-pending text-wl-pending" />
          {t("rating", { avg: format.number(rating, { maximumFractionDigits: 1 }), count: (reviews ?? []).length })}
        </p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* ---- reports against ----------------------------------------- */}
        <Section title={t("reportsAgainst")} count={reports.length}>
          {reports.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-wl-ink-soft">
              <BadgeCheck aria-hidden className="size-4 text-wl-success" />
              {t("noReports")}
            </p>
          ) : (
            <ul className="space-y-3">
              {reports.map((r) => {
                const reporter = Array.isArray(r.reporter) ? r.reporter[0] : r.reporter;
                const open = r.status === "open";
                return (
                  <li key={r.id} className={cn("space-y-2 rounded-2xl border p-3", open ? "border-wl-pending/50 bg-wl-pending-tint/40" : "border-wl-border")}>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", open ? "bg-wl-pending-tint text-wl-pending-text" : "bg-wl-chrome-soft")}>
                        {tReports(`status.${r.status as "open" | "actioned" | "dismissed"}`)}
                      </span>
                      <span className="font-semibold">{tReasons(r.reason as ReportReason)}</span>
                      <span className="text-xs text-wl-ink-muted">{date(r.created_at)}</span>
                    </div>
                    <p className="text-xs text-wl-ink-soft">
                      {r.target_type === "listing" ? (
                        <>
                          {t("aboutListing")}{" "}
                          <Link href={`/listings/${r.target_id}`} className="underline underline-offset-4">
                            {listingTitle.get(r.target_id) ?? "—"}
                          </Link>
                        </>
                      ) : (
                        t("aboutAccount")
                      )}
                      {reporter ? ` · ${tReports("by", { name: reporter.display_name })}` : ""}
                    </p>
                    {r.detail ? <p className="rounded-xl bg-wl-surface p-2 text-sm">{r.detail}</p> : null}
                    {open ? (
                      <div className="flex flex-wrap gap-2">
                        {r.target_type === "listing" ? (
                          <AdminAction label={tReports("removeListing")} title={tReports("removeListing")} confirmLabel={tReports("removeListing")} note="required" tone="danger" action={removeListingAction.bind(null, r.target_id)} />
                        ) : null}
                        <AdminAction label={tReports("markActioned")} title={tReports("markActioned")} confirmLabel={tReports("markActioned")} note="optional" tone="primary" action={handleReportAction.bind(null, r.id, "actioned")} />
                        <AdminAction label={tReports("dismiss")} title={tReports("dismiss")} confirmLabel={tReports("dismiss")} note="optional" action={handleReportAction.bind(null, r.id, "dismissed")} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        {/* ---- exchanges ------------------------------------------------- */}
        <Section title={t("exchanges")} count={exchanges.length}>
          {exchanges.length === 0 ? (
            <p className="text-sm text-wl-ink-soft">{t("noExchanges")}</p>
          ) : (
            <ul className="divide-y divide-wl-border">
              {exchanges.slice(0, 15).map((r) => {
                const listing = Array.isArray(r.listing) ? r.listing[0] : r.listing;
                const done = isDone(r);
                const status = done ? "completed" : (r.status as RequestStatus);
                return (
                  <li key={`${r.side}-${r.id}`} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{listing?.title ?? "—"}</span>
                      <span className="block text-xs text-wl-ink-soft">
                        {r.side === "provider" ? t("gave") : t("received")} · {date(r.created_at)}
                      </span>
                    </span>
                    <span className={cn("rounded-full border px-2 py-0.5 text-xs whitespace-nowrap", REQUEST_STATUS_STYLES[status])}>
                      {done ? t("completed") : tRStatus(r.status as RequestStatus)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        {/* ---- listings -------------------------------------------------- */}
        <Section title={t("listings")} count={(listings ?? []).length}>
          {(listings ?? []).length === 0 ? (
            <p className="text-sm text-wl-ink-soft">{t("noListings")}</p>
          ) : (
            <ul className="divide-y divide-wl-border">
              {(listings ?? []).slice(0, 15).map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                  <StreamChip type={l.waste_type as WasteType} className="py-0.5 text-xs" />
                  <Link href={`/listings/${l.id}`} className="min-w-0 flex-1 truncate font-semibold hover:underline">
                    {l.title}
                  </Link>
                  <span className={cn("rounded-full border px-2 py-0.5 text-xs", LISTING_STATUS_STYLES[l.status as ListingStatus])}>{tLStatus(l.status as ListingStatus)}</span>
                  {l.status !== "removed" && canAct ? (
                    <AdminAction label={tReports("removeListing")} title={tReports("removeListing")} confirmLabel={tReports("removeListing")} note="required" tone="danger" action={removeListingAction.bind(null, l.id)} />
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Section>

        {/* ---- reports filed + admin history ------------------------------- */}
        <div className="space-y-5">
          <Section title={t("reportsFiled")} count={(filed ?? []).length}>
            {(filed ?? []).length === 0 ? (
              <p className="text-sm text-wl-ink-soft">{t("noneFiled")}</p>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {(filed ?? []).map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2">
                    <span>{tReasons(r.reason as ReportReason)}</span>
                    <span className="text-xs text-wl-ink-muted">
                      {tReports(`status.${r.status as "open" | "actioned" | "dismissed"}`)} · {date(r.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title={t("history")} count={(history ?? []).length}>
            {(history ?? []).length === 0 ? (
              <p className="text-sm text-wl-ink-soft">{t("noHistory")}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {(history ?? []).map((h) => {
                  const actor = Array.isArray(h.actor) ? h.actor[0] : h.actor;
                  const detail = (h.detail ?? {}) as { reason?: string; note?: string };
                  return (
                    <li key={h.id} className="rounded-2xl bg-wl-chrome-soft/60 p-2.5">
                      <p className="font-mono text-xs">{h.action}</p>
                      <p className="text-xs text-wl-ink-soft">
                        {actor?.display_name ?? "—"} · {format.dateTime(new Date(h.created_at), { dateStyle: "medium", timeStyle: "short" })}
                      </p>
                      {detail.reason || detail.note ? <p className="mt-1 text-sm">{detail.reason ?? detail.note}</p> : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
