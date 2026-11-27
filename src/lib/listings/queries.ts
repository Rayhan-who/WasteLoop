import "server-only";
import { WASTE_TYPES, type WasteType } from "@/lib/domain";
import { recommendListings } from "@/lib/ml";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import type { Views } from "@/lib/supabase/database.types";
import { collectByDate, effectiveSort, type MarketplaceFilters, type SortBy } from "./filters";

/**
 * Marketplace reads. Browsing goes through search_listings() and the
 * listings_public view (no exact address, coarse point); filtering, distance
 * and sorting happen in SQL (§4.1).
 */
export const PAGE_SIZE = 20;
/** Map view shows up to this many pins in one go. */
export const MAP_LIMIT = 200;

export const LISTING_CARD_COLUMNS =
  "id, title, waste_type, quantity_value, quantity_unit, offer_type, price_amount, currency, available_until, pickup_area_label, status, created_at, provider_display_name, provider_org_name, provider_verified, cover_photo_path" as const;

export type ListingCardData = Pick<
  Views<"listings_public">,
  | "id"
  | "title"
  | "waste_type"
  | "quantity_value"
  | "quantity_unit"
  | "offer_type"
  | "price_amount"
  | "currency"
  | "available_until"
  | "pickup_area_label"
  | "status"
  | "created_at"
  | "provider_display_name"
  | "provider_org_name"
  | "provider_verified"
  | "cover_photo_path"
> & {
  /** Distance from the search centre in km (coarse point), when a centre is known. */
  distance_km?: number | null;
  approx_lat?: number | null;
  approx_lng?: number | null;
};

export type SearchCentre = { lat: number; lng: number; label: string | null; source: "page" | "profile" };

/**
 * Where to measure distance from: a centre chosen on the page (URL), else the
 * user's saved coarse area (profiles.approx_point), else none.
 */
export async function resolveCentre(filters: MarketplaceFilters): Promise<SearchCentre | null> {
  if (filters.lat !== undefined && filters.lng !== undefined) {
    return { lat: filters.lat, lng: filters.lng, label: filters.near ?? null, source: "page" };
  }
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_location");
  const row = data?.[0];
  if (!row || row.lat === null || row.lng === null) return null;
  return { lat: row.lat, lng: row.lng, label: row.label, source: "profile" };
}

type SearchArgs = {
  filters: MarketplaceFilters;
  centre: SearchCentre | null;
  sort: SortBy;
  limit: number;
  offset: number;
  type?: WasteType | null;
};

async function runSearch({ filters, centre, sort, limit, offset, type }: SearchArgs) {
  const supabase = await createClient();
  const wasteType = type === undefined ? filters.type : (type ?? undefined);
  const { data, error } = await supabase.rpc("search_listings", {
    p_lat: centre?.lat,
    p_lng: centre?.lng,
    p_radius_km: centre ? filters.radius : undefined,
    p_waste_types: wasteType ? [wasteType] : undefined,
    p_offer_types: filters.offer ? [filters.offer] : undefined,
    p_verified_only: filters.verified,
    p_collect_by: collectByDate(filters.collect)?.toISOString(),
    p_sort: sort,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  return data ?? [];
}

/**
 * One page of listings (or up to MAP_LIMIT for the map view).
 * FR-4.5 (deferred ML) hook: recommendListings() may re-order the page; today
 * it returns null and the documented fallback applies — nearest first when a
 * location is known, otherwise newest first.
 */
export async function getMarketplacePage(filters: MarketplaceFilters) {
  const centre = await resolveCentre(filters);
  const sort = effectiveSort(filters.sort, centre !== null);
  const isMap = filters.view === "map";
  const rows = await runSearch({
    filters,
    centre,
    sort,
    limit: isMap ? MAP_LIMIT : PAGE_SIZE,
    offset: isMap ? 0 : (filters.page - 1) * PAGE_SIZE,
  });
  let listings: ListingCardData[] = rows.map((r) => ({ ...r, currency: r.currency ?? "BDT" }));

  const user = await getCurrentUser();
  const order = await recommendListings(user?.id ?? null, listings.map((l) => l.id ?? "").filter(Boolean));
  if (order) {
    const rank = new Map(order.value.map((id, i) => [id, i]));
    listings = [...listings].sort((a, b) => (rank.get(a.id ?? "") ?? 1e9) - (rank.get(b.id ?? "") ?? 1e9));
  }

  return { listings, total: Number(rows[0]?.total_count ?? 0), centre, sort };
}

/** Listing count per stream under the other current filters, for the category tabs. */
export async function getCategoryCounts(filters: MarketplaceFilters, centre: SearchCentre | null): Promise<Record<WasteType | "all", number>> {
  const countFor = async (type: WasteType | null) => {
    const rows = await runSearch({ filters, centre, sort: "newest", limit: 1, offset: 0, type });
    return Number(rows[0]?.total_count ?? 0);
  };
  const [all, ...perType] = await Promise.all([countFor(null), ...WASTE_TYPES.map((t) => countFor(t))]);
  return Object.fromEntries([["all", all], ...WASTE_TYPES.map((t, i) => [t, perType[i]])]) as Record<WasteType | "all", number>;
}

/** How many live listings match a saved interest right now (FR-4.3). */
export async function countInterestMatches(interest: {
  wasteTypes: WasteType[];
  offerTypes: MarketplaceFilters["offer"][];
  lat: number;
  lng: number;
  radiusKm: number;
}): Promise<number> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("search_listings", {
    p_lat: interest.lat,
    p_lng: interest.lng,
    p_radius_km: interest.radiusKm,
    p_waste_types: interest.wasteTypes.length ? interest.wasteTypes : undefined,
    p_offer_types: interest.offerTypes.length ? (interest.offerTypes as NonNullable<MarketplaceFilters["offer"]>[]) : undefined,
    p_limit: 1,
  });
  return Number(data?.[0]?.total_count ?? 0);
}

/** Latest public listings, for the dashboard preview. */
export async function getLatestListings(limit: number): Promise<ListingCardData[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("listings_public")
    .select(LISTING_CARD_COLUMNS)
    .eq("status", "available")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data ?? []) as ListingCardData[];
}

/** Public URL of a listing photo in the public listing-photos bucket. */
export async function listingPhotoUrl(path: string | null): Promise<string | null> {
  if (!path) return null;
  const supabase = await createClient();
  return supabase.storage.from("listing-photos").getPublicUrl(path).data.publicUrl;
}
