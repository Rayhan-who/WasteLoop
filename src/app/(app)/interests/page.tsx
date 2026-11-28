import type { Metadata } from "next";
import Link from "next/link";
import { BellPlus, Bookmark, MapPin } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { InterestActions } from "@/components/interests/interest-actions";
import { StreamChip } from "@/components/listings/stream-chip";
import { Button } from "@/components/ui/button";
import type { ListingOfferType, WasteType } from "@/lib/domain";
import { marketplaceHref, parseMarketplaceFilters } from "@/lib/listings/filters";
import { countInterestMatches } from "@/lib/listings/queries";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("interests"))("title") };
}

/** FR-4.3 saved interests: what to be told about, with live match counts. */
export default async function InterestsPage() {
  const [t, tOffer, format, supabase] = await Promise.all([
    getTranslations("interests"),
    getTranslations("offerTypes"),
    getFormatter(),
    createClient(),
  ]);
  const { data } = await supabase.rpc("my_interests");
  const interests = data ?? [];
  const matches = await Promise.all(
    interests.map((i) =>
      countInterestMatches({
        wasteTypes: (i.waste_types ?? []) as WasteType[],
        offerTypes: (i.offer_types ?? []) as ListingOfferType[],
        lat: i.lat ?? 0,
        lng: i.lng ?? 0,
        radiusKm: Number(i.max_distance_km ?? 10),
      }),
    ),
  );
  const base = parseMarketplaceFilters({});

  return (
    <>
      <PageBanner title={t("title")} subtitle={t("subtitle")}>
        <Button asChild size="lg" className="h-12 rounded-full bg-wl-on-inverse px-6 text-wl-inverse hover:bg-wl-on-inverse/90">
          <Link href="/interests/new">
            <BellPlus aria-hidden className="size-4" />
            {t("new")}
          </Link>
        </Button>
      </PageBanner>

      <div className="mx-auto max-w-4xl space-y-4 px-4 py-6 md:px-8">
        <p className="rounded-xl bg-wl-chrome-soft p-3 text-sm text-wl-ink-soft">{t("alertsNote")}</p>

        {interests.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface px-6 py-14 text-center">
            <Bookmark aria-hidden className="size-10 text-wl-ink-muted" />
            <h2 className="text-lg font-medium">{t("emptyTitle")}</h2>
            <p className="max-w-sm text-wl-ink-soft">{t("emptyBody")}</p>
            <Button asChild size="lg" className="h-12 rounded-full px-6">
              <Link href="/interests/new">{t("new")}</Link>
            </Button>
          </div>
        ) : (
          <ul className="space-y-3">
            {interests.map((i, idx) => {
              const types = (i.waste_types ?? []) as WasteType[];
              const offers = (i.offer_types ?? []) as ListingOfferType[];
              const radius = Number(i.max_distance_km ?? 10);
              const href = marketplaceHref(base, {
                type: types.length === 1 ? types[0] : undefined,
                offer: offers.length === 1 ? offers[0] : undefined,
                lat: i.lat ?? undefined,
                lng: i.lng ?? undefined,
                near: i.label ?? undefined,
                radius: [2, 5, 10, 25, 50].includes(radius) ? radius : undefined,
              });
              return (
                <li key={i.id} className={cn("space-y-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-4", !i.is_active && "opacity-70")}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="font-medium">{i.label || t("untitled")}</h2>
                      <p className="flex items-center gap-1 text-sm text-wl-ink-soft">
                        <MapPin aria-hidden className="size-4" />
                        {t("withinKmOf", { km: format.number(radius) })}
                      </p>
                    </div>
                    <span className={cn("rounded-full px-2.5 py-1 text-xs", i.is_active ? "bg-wl-success-tint text-wl-success" : "bg-wl-chrome-soft text-wl-ink-soft")}>
                      {i.is_active ? t("active") : t("paused")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {types.length === 0 ? <span className="rounded-full bg-wl-chrome-soft px-2.5 py-1 text-sm">{t("anyStream")}</span> : types.map((type) => <StreamChip key={type} type={type} />)}
                    {offers.length === 0 ? (
                      <span className="rounded-full bg-wl-chrome-soft px-2.5 py-1 text-sm">{t("anyOffer")}</span>
                    ) : (
                      offers.map((o) => (
                        <span key={o} className="rounded-full bg-wl-chrome-soft px-2.5 py-1 text-sm">
                          {tOffer(o)}
                        </span>
                      ))
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-wl-border pt-3">
                    <Link href={href} className="text-sm font-medium underline-offset-4 hover:underline">
                      {t("matchesNow", { count: matches[idx] })}
                    </Link>
                    <InterestActions id={i.id as string} active={Boolean(i.is_active)} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
