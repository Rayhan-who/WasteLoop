import { LISTING_OFFER_TYPES, WASTE_TYPES, type ListingOfferType, type WasteType } from "@/lib/domain";
import { isInBangladesh } from "@/lib/geo/bounds";

/**
 * Marketplace filters (FR-4.1, FR-4.2), held entirely in the URL so every
 * state is linkable and server-rendered. Shared by the server page and the
 * client controls.
 */
export const RADIUS_OPTIONS_KM = [2, 5, 10, 25, 50] as const;
export const COLLECT_OPTIONS = ["today", "3d", "7d"] as const;
export const SORT_OPTIONS = ["nearest", "newest", "ending"] as const;

export type CollectBy = (typeof COLLECT_OPTIONS)[number];
export type SortBy = (typeof SORT_OPTIONS)[number];
export type MarketView = "list" | "map";

export type MarketplaceFilters = {
  type?: WasteType;
  offer?: ListingOfferType;
  /** km; undefined = any distance */
  radius?: number;
  collect?: CollectBy;
  verified: boolean;
  /** undefined = default (nearest when a centre is known, otherwise newest) */
  sort?: SortBy;
  /** Search centre chosen on this page (overrides the saved profile area). */
  lat?: number;
  lng?: number;
  /** Label for a centre chosen on this page, e.g. "Dhanmondi, Dhaka". */
  near?: string;
  view: MarketView;
  page: number;
};

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const includes = <T extends string>(list: readonly T[], v: string | undefined): v is T => v !== undefined && (list as readonly string[]).includes(v);

/** Parse untrusted search params. Anything invalid is dropped. */
export function parseMarketplaceFilters(params: Params): MarketplaceFilters {
  const type = one(params.type);
  const offer = one(params.offer);
  const collect = one(params.collect);
  const sort = one(params.sort);
  const radius = Number(one(params.radius));
  const lat = Number(one(params.lat));
  const lng = Number(one(params.lng));
  const page = Number.parseInt(one(params.page) ?? "1", 10);
  const hasCentre = Number.isFinite(lat) && Number.isFinite(lng) && one(params.lat) !== undefined && isInBangladesh({ lat, lng });
  const near = one(params.near)?.trim().slice(0, 120);

  return {
    type: includes(WASTE_TYPES, type) ? type : undefined,
    offer: includes(LISTING_OFFER_TYPES, offer) ? offer : undefined,
    radius: (RADIUS_OPTIONS_KM as readonly number[]).includes(radius) ? radius : undefined,
    collect: includes(COLLECT_OPTIONS, collect) ? collect : undefined,
    verified: one(params.verified) === "1",
    sort: includes(SORT_OPTIONS, sort) ? sort : undefined,
    lat: hasCentre ? lat : undefined,
    lng: hasCentre ? lng : undefined,
    near: hasCentre && near ? near : undefined,
    view: one(params.view) === "map" ? "map" : "list",
    page: Number.isFinite(page) && page > 0 ? Math.min(page, 500) : 1,
  };
}

/**
 * Build a marketplace URL from the current filters plus changes. Changing any
 * filter resets to page 1; pass `page` explicitly to paginate.
 */
export function marketplaceHref(current: MarketplaceFilters, changes: Partial<MarketplaceFilters> = {}): string {
  const next: MarketplaceFilters = { ...current, page: 1, ...changes };
  const p = new URLSearchParams();
  if (next.type) p.set("type", next.type);
  if (next.offer) p.set("offer", next.offer);
  if (next.radius) p.set("radius", String(next.radius));
  if (next.collect) p.set("collect", next.collect);
  if (next.verified) p.set("verified", "1");
  if (next.sort) p.set("sort", next.sort);
  if (next.lat !== undefined && next.lng !== undefined) {
    p.set("lat", next.lat.toFixed(4));
    p.set("lng", next.lng.toFixed(4));
    if (next.near) p.set("near", next.near);
  }
  if (next.view === "map") p.set("view", "map");
  if (next.page > 1) p.set("page", String(next.page));
  const q = p.toString();
  return q ? `/marketplace?${q}` : "/marketplace";
}

/** "Can collect by" cut-off. "today" ends at midnight Dhaka time (UTC+6, no DST). */
export function collectByDate(collect: CollectBy | undefined, now: Date = new Date()): Date | undefined {
  if (!collect) return undefined;
  if (collect === "3d") return new Date(now.getTime() + 3 * 86_400_000);
  if (collect === "7d") return new Date(now.getTime() + 7 * 86_400_000);
  const offset = 6 * 3_600_000;
  const wall = new Date(now.getTime() + offset);
  wall.setUTCHours(23, 59, 59, 999);
  return new Date(wall.getTime() - offset);
}

/** Effective sort: "nearest" needs a centre; without one fall back to newest. */
export function effectiveSort(sort: SortBy | undefined, hasCentre: boolean): SortBy {
  if (sort === "nearest" && !hasCentre) return "newest";
  return sort ?? (hasCentre ? "nearest" : "newest");
}
