import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BadgeCheck, CalendarDays, MapPin, Star } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { ListingCard } from "@/components/listings/listing-card";
import { ReportButton } from "@/components/trust/report-button";
import { ROLE_ICONS, type SelfServiceRole } from "@/lib/design/roles";
import { LISTING_CARD_COLUMNS, listingPhotoUrl, type ListingCardData } from "@/lib/listings/queries";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

type Params = { id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return {};
  const supabase = await createClient();
  const { data } = await supabase.from("profiles_public").select("display_name, org_name").eq("id", id).maybeSingle();
  return { title: data?.org_name ?? data?.display_name ?? undefined };
}

/** FR-8.2 public profile: roles, verified badge, average rating, reviews, current listings. */
export default async function ProfilePage({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [t, tRoles, format, supabase, me] = await Promise.all([
    getTranslations("profile"),
    getTranslations("roles"),
    getFormatter(),
    createClient(),
    getCurrentUser(),
  ]);

  const [{ data: person }, { data: reviews }, { data: listings }] = await Promise.all([
    supabase
      .from("profiles_public")
      .select("id, display_name, org_name, bio, general_location, roles, is_verified, rating_avg, rating_count, created_at")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("reviews").select("id, rating, comment, created_at, reviewer_id").eq("reviewee_id", id).order("created_at", { ascending: false }).limit(30),
    supabase.from("listings_public").select(LISTING_CARD_COLUMNS).eq("provider_id", id).order("created_at", { ascending: false }).limit(12),
  ]);
  if (!person) notFound();

  const reviewerIds = [...new Set((reviews ?? []).map((r) => r.reviewer_id))];
  const { data: reviewers } = reviewerIds.length
    ? await supabase.from("profiles_public").select("id, display_name, org_name").in("id", reviewerIds)
    : { data: [] };
  const nameOf = new Map((reviewers ?? []).map((r) => [r.id, r.org_name ?? r.display_name]));
  const cards = (listings ?? []) as ListingCardData[];
  const photos = await Promise.all(cards.map((l) => listingPhotoUrl(l.cover_photo_path)));
  const now = new Date();
  const name = person.org_name ?? person.display_name ?? "";
  const roles = ((person.roles as string[] | null) ?? []).filter((r): r is SelfServiceRole => r in ROLE_ICONS);

  return (
    <>
      <PageBanner eyebrow={person.org_name ? (person.display_name ?? undefined) : undefined} title={name} subtitle={person.general_location ?? undefined} />
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 md:px-8">
        <section className="flex flex-wrap items-start justify-between gap-4 wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {person.is_verified ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-wl-success-tint px-2.5 py-1 text-sm text-wl-success">
                  <BadgeCheck aria-hidden className="size-4" />
                  {t("verified")}
                </span>
              ) : null}
              {roles.map((r) => {
                const Icon = ROLE_ICONS[r];
                return (
                  <span key={r} className="inline-flex items-center gap-1 rounded-full bg-wl-chrome-soft px-2.5 py-1 text-sm">
                    <Icon aria-hidden className="size-4" />
                    {tRoles(r)}
                  </span>
                );
              })}
            </div>
            {person.bio ? <p className="max-w-2xl leading-relaxed">{person.bio}</p> : null}
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-wl-ink-soft">
              {person.general_location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin aria-hidden className="size-4" />
                  {person.general_location}
                </span>
              ) : null}
              {person.created_at ? (
                <span className="inline-flex items-center gap-1">
                  <CalendarDays aria-hidden className="size-4" />
                  {t("memberSince", { date: format.dateTime(new Date(person.created_at), { month: "long", year: "numeric" }) })}
                </span>
              ) : null}
            </p>
          </div>
          <div className="space-y-2 text-right">
            {person.rating_count ? (
              <p className="flex items-center justify-end gap-1 text-2xl font-medium">
                <Star aria-hidden className="size-6 fill-current text-wl-pending" />
                {format.number(Number(person.rating_avg), { maximumFractionDigits: 1 })}
                <span className="text-sm font-normal text-wl-ink-soft">({t("reviewCount", { count: person.rating_count })})</span>
              </p>
            ) : (
              <p className="text-sm text-wl-ink-muted">{t("noReviews")}</p>
            )}
            {me && me.id !== id ? <ReportButton targetType="user" targetId={id} /> : null}
          </div>
        </section>

        {cards.length > 0 ? (
          <section aria-labelledby="profile-listings" className="space-y-3">
            <h2 id="profile-listings" className="text-xl font-medium">
              {t("listings")}
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map((l, i) => (
                <li key={l.id}>
                  <ListingCard listing={l} photoUrl={photos[i]} now={now} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="profile-reviews" className="space-y-3">
          <h2 id="profile-reviews" className="text-xl font-medium">
            {t("reviews")}
          </h2>
          {(reviews ?? []).length === 0 ? (
            <p className="rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface p-6 text-center text-wl-ink-soft">{t("noReviewsYet")}</p>
          ) : (
            <ul className="space-y-3">
              {(reviews ?? []).map((r) => (
                <li key={r.id} className="space-y-1 wl-card rounded-3xl border border-wl-border bg-wl-surface p-4">
                  <p className="flex items-center gap-2">
                    <span className="flex" role="img" aria-label={t("stars", { count: r.rating })}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} aria-hidden className={n <= r.rating ? "size-4 fill-current text-wl-pending" : "size-4 text-wl-grey-300"} />
                      ))}
                    </span>
                    <span className="text-sm font-medium">{nameOf.get(r.reviewer_id) ?? t("formerMember")}</span>
                    <span className="text-xs text-wl-ink-muted">{format.dateTime(new Date(r.created_at), { dateStyle: "medium" })}</span>
                  </p>
                  {r.comment ? <p className="text-sm leading-relaxed">{r.comment}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
