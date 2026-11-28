import Link from "next/link";
import { LayoutGrid, List, Map as MapIcon, SlidersHorizontal } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import { LISTING_OFFER_TYPES, WASTE_TYPES, type WasteType } from "@/lib/domain";
import { COLLECT_OPTIONS, RADIUS_OPTIONS_KM, SORT_OPTIONS, marketplaceHref, type MarketplaceFilters, type SortBy } from "@/lib/listings/filters";
import { cn } from "@/lib/utils";

/**
 * Marketplace filter controls. Every control is a plain link to a URL with
 * the new filter applied, so filtering works without JavaScript, is keyboard
 * accessible, and every result set can be bookmarked or shared.
 */

const pill = (active: boolean) =>
  cn(
    "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm whitespace-nowrap transition-colors",
    active ? "border-wl-inverse bg-wl-inverse text-wl-on-inverse" : "border-wl-border bg-wl-surface text-wl-ink hover:border-wl-grey-300",
  );

const chip = (active: boolean, disabled = false) =>
  cn(
    "inline-flex min-h-10 items-center rounded-full border px-3 text-sm transition-colors",
    disabled && "pointer-events-none opacity-40",
    active ? "border-wl-ink bg-wl-chrome-soft font-medium text-wl-ink" : "border-wl-border text-wl-ink-soft hover:text-wl-ink",
  );

/** Waste-stream tabs with counts. Stream colour only on the small icon (never a fill). */
export function CategoryTabs({ filters, counts }: { filters: MarketplaceFilters; counts: Record<WasteType | "all", number> }) {
  const t = useTranslations();
  const format = useFormatter();
  return (
    <nav aria-label={t("market.categories")} className="-mx-4 overflow-x-auto px-4 pb-1">
      <ul className="flex gap-2">
        <li>
          <Link href={marketplaceHref(filters, { type: undefined })} aria-current={!filters.type ? "page" : undefined} className={pill(!filters.type)}>
            <LayoutGrid aria-hidden className="size-4" />
            {t("market.all")}
            <span className="opacity-60">{format.number(counts.all)}</span>
          </Link>
        </li>
        {WASTE_TYPES.map((type) => {
          const style = WASTE_STREAM_STYLES[type];
          const Icon = style.icon;
          const active = filters.type === type;
          return (
            <li key={type}>
              <Link href={marketplaceHref(filters, { type })} aria-current={active ? "page" : undefined} className={pill(active)}>
                <Icon aria-hidden className={cn("size-4", !active && style.iconColor)} />
                {t(`streams.${type}`)}
                <span className="opacity-60">{format.number(counts[type])}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Offer-type filter: Any / Free / Donation / For sale. */
export function OfferFilter({ filters }: { filters: MarketplaceFilters }) {
  const t = useTranslations();
  return (
    <nav aria-label={t("market.offerFilter")} className="flex flex-wrap gap-1.5">
      <Link href={marketplaceHref(filters, { offer: undefined })} aria-current={!filters.offer ? "page" : undefined} className={chip(!filters.offer)}>
        {t("market.anyOffer")}
      </Link>
      {LISTING_OFFER_TYPES.map((o) => (
        <Link key={o} href={marketplaceHref(filters, { offer: o })} aria-current={filters.offer === o ? "page" : undefined} className={chip(filters.offer === o)}>
          {t(`offerTypes.${o}`)}
        </Link>
      ))}
    </nav>
  );
}

/** List / Map toggle (FR-4.4). */
export function ViewToggle({ filters }: { filters: MarketplaceFilters }) {
  const t = useTranslations("market");
  const item = (active: boolean) =>
    cn("inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm", active ? "bg-wl-inverse text-wl-on-inverse" : "text-wl-ink-soft hover:text-wl-ink");
  return (
    <nav aria-label={t("viewLabel")} className="inline-flex rounded-full border border-wl-border bg-wl-surface p-1">
      <Link href={marketplaceHref(filters, { view: "list" })} aria-current={filters.view === "list" ? "page" : undefined} className={item(filters.view === "list")}>
        <List aria-hidden className="size-4" />
        {t("viewList")}
      </Link>
      <Link href={marketplaceHref(filters, { view: "map" })} aria-current={filters.view === "map" ? "page" : undefined} className={item(filters.view === "map")}>
        <MapIcon aria-hidden className="size-4" />
        {t("viewMap")}
      </Link>
    </nav>
  );
}

/**
 * Distance, "can collect by", verified-only and sort (FR-4.2), in a native
 * disclosure so it works without JavaScript. Opens by default when any of
 * these filters is active.
 */
export function MoreFilters({ filters, hasCentre, sort }: { filters: MarketplaceFilters; hasCentre: boolean; sort: SortBy }) {
  const t = useTranslations("market");
  const active = [filters.radius, filters.collect, filters.verified || undefined, filters.sort].filter(Boolean).length;
  return (
    <details open={active > 0} className="group wl-card rounded-3xl border border-wl-border bg-wl-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal aria-hidden className="size-4" />
        {t("moreFilters")}
        {active > 0 ? <span className="rounded-full bg-wl-inverse px-2 text-xs text-wl-on-inverse">{active}</span> : null}
        <span aria-hidden className="ml-auto text-wl-ink-muted transition-transform group-open:rotate-180">▾</span>
      </summary>
      <div className="grid gap-5 border-t border-wl-border p-4 md:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("distance")}</p>
          {!hasCentre ? <p className="text-xs text-wl-ink-muted">{t("distanceNeedsLocation")}</p> : null}
          <div className="flex flex-wrap gap-1.5">
            <Link href={marketplaceHref(filters, { radius: undefined })} className={chip(!filters.radius, !hasCentre)} aria-disabled={!hasCentre || undefined}>
              {t("anyDistance")}
            </Link>
            {RADIUS_OPTIONS_KM.map((km) => (
              <Link
                key={km}
                href={marketplaceHref(filters, { radius: km })}
                className={chip(filters.radius === km, !hasCentre)}
                aria-disabled={!hasCentre || undefined}
                aria-current={filters.radius === km ? "true" : undefined}
              >
                {t("withinKm", { km })}
              </Link>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t("collectBy")}</p>
          <div className="flex flex-wrap gap-1.5">
            <Link href={marketplaceHref(filters, { collect: undefined })} className={chip(!filters.collect)}>
              {t("anyTime")}
            </Link>
            {COLLECT_OPTIONS.map((c) => (
              <Link key={c} href={marketplaceHref(filters, { collect: c })} className={chip(filters.collect === c)} aria-current={filters.collect === c ? "true" : undefined}>
                {t(`collect.${c}`)}
              </Link>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t("sortBy")}</p>
          <div className="flex flex-wrap gap-1.5">
            {SORT_OPTIONS.map((s) => (
              <Link
                key={s}
                href={marketplaceHref(filters, { sort: s })}
                className={chip(sort === s, s === "nearest" && !hasCentre)}
                aria-disabled={(s === "nearest" && !hasCentre) || undefined}
                aria-current={sort === s ? "true" : undefined}
              >
                {t(`sort.${s}`)}
              </Link>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium">{t("providers")}</p>
          <Link href={marketplaceHref(filters, { verified: !filters.verified })} className={chip(filters.verified)} aria-pressed={filters.verified}>
            {filters.verified ? "✓ " : ""}
            {t("verifiedOnly")}
          </Link>
        </div>

        {active > 0 ? (
          <div className="md:col-span-2">
            <Link
              href={marketplaceHref(filters, { radius: undefined, collect: undefined, verified: false, sort: undefined })}
              className="text-sm underline underline-offset-4"
            >
              {t("clearFilters")}
            </Link>
          </div>
        ) : null}
      </div>
    </details>
  );
}
