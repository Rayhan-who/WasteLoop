import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, PackageSearch } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { CategoryTabs, MoreFilters, OfferFilter, ViewToggle } from "@/components/listings/category-tabs";
import { ListingCard } from "@/components/listings/listing-card";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { LocationBar } from "@/components/listings/location-bar";
import { SaveSearch } from "@/components/listings/save-search";
import { MarketMapLoader } from "@/components/map/market-map-loader";
import { Button } from "@/components/ui/button";
import type { WasteType } from "@/lib/domain";
import { marketplaceHref, parseMarketplaceFilters } from "@/lib/listings/filters";
import { PAGE_SIZE, getCategoryCounts, getMarketplacePage, listingPhotoUrl } from "@/lib/listings/queries";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("market"))("title") };
}

/**
 * Marketplace (FR-4.1–4.4): category tabs, offer filter, distance from the
 * user's location, availability, verified-only, sorting, and a list or map
 * view. All filtering, distance and sorting run in SQL (search_listings).
 */
export default async function MarketplacePage({ searchParams }: PageProps<"/marketplace">) {
  const filters = parseMarketplaceFilters(await searchParams);
  const [t, tStreams, tOffer, format, page] = await Promise.all([
    getTranslations("market"),
    getTranslations("streams"),
    getTranslations("offerTypes"),
    getFormatter(),
    getMarketplacePage(filters),
  ]);
  const counts = await getCategoryCounts(filters, page.centre);
  const isMap = filters.view === "map";
  const photos = isMap ? [] : await Promise.all(page.listings.map((l) => listingPhotoUrl(l.cover_photo_path)));
  const pages = Math.max(1, Math.ceil(page.total / PAGE_SIZE));
  const now = new Date();

  const suggestedLabel = [filters.type ? tStreams(filters.type) : t("all"), page.centre?.label].filter(Boolean).join(" · ");

  return (
    <>
      <PageBanner eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 md:px-8">
        <LocationBar filters={filters} centre={page.centre} />
        <CategoryTabs filters={filters} counts={counts} />
        <MoreFilters filters={filters} hasCentre={page.centre !== null} sort={page.sort} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <OfferFilter filters={filters} />
          <div className="flex flex-wrap items-center gap-2">
            <SaveSearch
              type={filters.type}
              offer={filters.offer}
              radiusKm={filters.radius}
              centre={page.centre ? { lat: page.centre.lat, lng: page.centre.lng } : null}
              suggestedLabel={suggestedLabel}
            />
            <ViewToggle filters={filters} />
          </div>
        </div>

        <p className="text-sm text-wl-ink-soft" aria-live="polite">
          {t("resultCount", { count: page.total, formatted: format.number(page.total) })}
          {page.centre && filters.radius ? ` · ${t("withinKm", { km: filters.radius })}` : ""}
        </p>

        {page.listings.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface px-6 py-16 text-center">
            <PackageSearch aria-hidden className="size-10 text-wl-ink-muted" />
            <h2 className="text-lg font-medium">{t("emptyTitle")}</h2>
            <p className="max-w-sm text-wl-ink-soft">{t("emptyBody")}</p>
            <Button asChild variant="outline" className="rounded-full">
              <Link href="/marketplace">{t("showAll")}</Link>
            </Button>
          </div>
        ) : isMap ? (
          <>
            <MarketMapLoader
              label={t("mapLabel")}
              viewLabel={t("viewListing")}
              centre={page.centre ? { lat: page.centre.lat, lng: page.centre.lng } : null}
              radiusKm={filters.radius}
              listings={page.listings
                .filter((l) => l.id && l.approx_lat != null && l.approx_lng != null)
                .map((l) => ({
                  id: l.id as string,
                  title: l.title ?? "",
                  wasteType: l.waste_type as WasteType,
                  lat: l.approx_lat as number,
                  lng: l.approx_lng as number,
                  area: l.pickup_area_label ?? "",
                  streamLabel: tStreams(l.waste_type as WasteType),
                  offer:
                    l.offer_type === "for_sale" && l.price_amount !== null
                      ? format.number(Number(l.price_amount), { style: "currency", currency: l.currency ?? "BDT", maximumFractionDigits: 0 })
                      : tOffer(l.offer_type as "free" | "donation"),
                }))}
            />
            <p className="text-xs text-wl-ink-muted">{t("mapPrivacy")}</p>
          </>
        ) : (
          <Stagger as="ul" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {page.listings.map((listing, i) => (
              <StaggerItem as="li" key={listing.id}>
                <ListingCard listing={listing} photoUrl={photos[i]} now={now} />
              </StaggerItem>
            ))}
          </Stagger>
        )}

        {!isMap && pages > 1 ? (
          <nav aria-label={t("pagination")} className="flex items-center justify-center gap-3 pt-2">
            {filters.page > 1 ? (
              <Button asChild variant="outline" className="rounded-full">
                <Link href={marketplaceHref(filters, { page: filters.page - 1 })} rel="prev">
                  <ChevronLeft aria-hidden className="size-4" />
                  {t("previous")}
                </Link>
              </Button>
            ) : null}
            <span className="text-sm text-wl-ink-soft">{t("pageOf", { page: format.number(filters.page), pages: format.number(pages) })}</span>
            {filters.page < pages ? (
              <Button asChild variant="outline" className="rounded-full">
                <Link href={marketplaceHref(filters, { page: filters.page + 1 })} rel="next">
                  {t("next")}
                  <ChevronRight aria-hidden className="size-4" />
                </Link>
              </Button>
            ) : null}
          </nav>
        ) : null}
      </div>
    </>
  );
}
