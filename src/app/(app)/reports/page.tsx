import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleDot, Flag, Hash, ImageIcon, MessageSquareText, Plus, ShieldCheck, UserRound, XCircle, type LucideIcon } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { REPORT_EVIDENCE_BUCKET, type ReportReason } from "@/lib/report-reasons";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("reports"))("title") };
}

type Status = "open" | "actioned" | "dismissed";
const STATUS: Record<Status, { icon: LucideIcon; className: string }> = {
  open: { icon: CircleDot, className: "bg-wl-pending-tint text-wl-pending-text" },
  actioned: { icon: CheckCircle2, className: "bg-wl-success-tint text-wl-success" },
  dismissed: { icon: XCircle, className: "bg-wl-chrome-soft text-wl-ink-soft" },
};

/**
 * FR-8.3 the member's report centre: every report they have sent, what it
 * was about (post ID or member), their description and screenshots, and
 * where it stands. Reports are private: RLS shows a member only their own.
 */
export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const sp = await searchParams;
  const [t, tReasons, format, user, supabase] = await Promise.all([
    getTranslations("reports"),
    getTranslations("report.reasons"),
    getFormatter(),
    getCurrentUser(),
    createClient(),
  ]);
  const { data } = await supabase
    .from("reports")
    .select("id, target_type, target_id, listing_ref, reason, detail, evidence_paths, status, created_at, handled_at")
    .eq("reporter_id", user?.id ?? "")
    .order("created_at", { ascending: false })
    .limit(50);
  const reports = data ?? [];

  // What each report is about: the post's title (if the reporter can still see it) or the member's name.
  const listingIds = [...new Set(reports.filter((r) => r.target_type === "listing").map((r) => r.target_id))];
  const userIds = [...new Set(reports.filter((r) => r.target_type === "user").map((r) => r.target_id))];
  const allPaths = reports.flatMap((r) => r.evidence_paths ?? []);
  const [listingRows, people, signed] = await Promise.all([
    Promise.all(listingIds.map(async (id) => (await supabase.rpc("lookup_listing_ref", { p_listing_id: id })).data?.[0] ?? null)),
    userIds.length ? (await supabase.from("profiles_public").select("id, display_name, org_name").in("id", userIds)).data ?? [] : [],
    allPaths.length ? (await supabase.storage.from(REPORT_EVIDENCE_BUCKET).createSignedUrls(allPaths, 600)).data ?? [] : [],
  ]);
  const titles = new Map(listingRows.flatMap((l) => (l ? [[l.id, l.title] as const] : [])));
  const names = new Map(people.map((p) => [p.id, p.org_name ?? p.display_name]));
  const urls = new Map(signed.map((s) => [s.path, s.signedUrl]));
  const openCount = reports.filter((r) => r.status === "open").length;

  const steps: { icon: LucideIcon; key: "find" | "describe" | "review" }[] = [
    { icon: Hash, key: "find" },
    { icon: ImageIcon, key: "describe" },
    { icon: ShieldCheck, key: "review" },
  ];

  return (
    <>
      <PageBanner eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")}>
        <Link
          href="/reports/new"
          className="inline-flex h-12 items-center gap-2 self-start rounded-full bg-wl-lime px-5 font-semibold text-wl-on-lime shadow-[var(--shadow-lift)] transition-transform hover:-translate-y-0.5"
        >
          <Plus aria-hidden className="size-5" />
          {t("new")}
        </Link>
      </PageBanner>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-8">
        {sp.sent ? (
          <p role="status" className="flex animate-fade-up items-center gap-3 rounded-3xl border border-wl-success/30 bg-wl-success-tint p-4 text-sm text-wl-success">
            <CheckCircle2 aria-hidden className="size-5 shrink-0" />
            {t("sent")}
          </p>
        ) : null}

        <Stagger as="ul" label={t("howTitle")} className="grid gap-3 md:grid-cols-3">
          {steps.map((s, i) => (
            <StaggerItem key={s.key} as="li" className="wl-card wl-lift flex gap-3 rounded-3xl border border-wl-border bg-wl-surface p-4">
              <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-wl-lime-soft text-wl-lime-text">
                <s.icon className="size-5" />
              </span>
              <span>
                <span className="block text-xs font-semibold tracking-wide text-wl-ink-muted uppercase">{t("step", { n: i + 1 })}</span>
                <span className="block font-semibold">{t(`how.${s.key}.title`)}</span>
                <span className="block text-sm text-wl-ink-soft">{t(`how.${s.key}.body`)}</span>
              </span>
            </StaggerItem>
          ))}
        </Stagger>

        <section aria-labelledby="my-reports" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="my-reports" className="font-display text-xl font-bold">
              {t("mine")}
            </h2>
            <p className="text-sm text-wl-ink-soft">{t("summary", { total: reports.length, open: openCount })}</p>
          </div>

          {reports.length === 0 ? (
            <Reveal className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-wl-grey-200 bg-wl-surface p-10 text-center">
              <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-wl-lime-soft text-wl-lime-text">
                <ShieldCheck className="size-7" />
              </span>
              <p className="font-semibold">{t("emptyTitle")}</p>
              <p className="max-w-sm text-sm text-wl-ink-soft">{t("emptyBody")}</p>
            </Reveal>
          ) : (
            <ul className="space-y-3">
              {reports.map((r) => {
                const status = r.status as Status;
                const S = STATUS[status];
                const shots = (r.evidence_paths ?? []).map((p) => urls.get(p)).filter((u): u is string => !!u);
                const isListing = r.target_type === "listing";
                const about = isListing ? titles.get(r.target_id) : names.get(r.target_id);
                return (
                  <li key={r.id} className="wl-card space-y-3 rounded-3xl border border-wl-border bg-wl-surface p-4 md:p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", S.className)}>
                        <S.icon aria-hidden className="size-3.5" />
                        {t(`status.${status}`)}
                      </span>
                      {isListing && r.listing_ref ? (
                        <span className="rounded-md bg-wl-inverse px-2 py-0.5 font-mono text-xs font-semibold tracking-wider text-wl-on-inverse">{r.listing_ref}</span>
                      ) : null}
                      <span className="inline-flex items-center gap-1 text-sm font-medium">
                        <Flag aria-hidden className="size-3.5 text-wl-ink-muted" />
                        {tReasons(r.reason as ReportReason)}
                      </span>
                      <span className="ml-auto text-xs text-wl-ink-muted">{format.dateTime(new Date(r.created_at), { dateStyle: "medium", timeStyle: "short" })}</span>
                    </div>
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      {isListing ? <Hash aria-hidden className="size-4 text-wl-ink-muted" /> : <UserRound aria-hidden className="size-4 text-wl-ink-muted" />}
                      <span className="text-wl-ink-soft">{t(isListing ? "aboutPost" : "aboutMember")}</span>
                      {isListing && about ? (
                        <Link href={`/listings/${r.target_id}`} className="font-medium hover:underline">
                          {about}
                        </Link>
                      ) : (
                        <span className="font-medium">{about ?? t("unavailable")}</span>
                      )}
                    </p>
                    {r.detail ? (
                      <p className="flex gap-2 rounded-2xl bg-wl-chrome-soft p-3 text-sm whitespace-pre-line">
                        <MessageSquareText aria-hidden className="mt-0.5 size-4 shrink-0 text-wl-ink-muted" />
                        {r.detail}
                      </p>
                    ) : null}
                    {shots.length ? (
                      <ul className="flex flex-wrap gap-2" aria-label={t("shots", { count: shots.length })}>
                        {shots.map((u, i) => (
                          <li key={u}>
                            <a href={u} target="_blank" rel="noopener noreferrer" className="block size-20 overflow-hidden rounded-xl border border-wl-border">
                              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                              <img src={u} alt={t("shotAlt", { n: i + 1 })} className="size-full object-cover" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="text-xs text-wl-ink-muted">
                      {status === "open"
                        ? t("openNote")
                        : t(status === "actioned" ? "actionedNote" : "dismissedNote", {
                            date: format.dateTime(new Date(r.handled_at ?? r.created_at), { dateStyle: "medium" }),
                          })}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
