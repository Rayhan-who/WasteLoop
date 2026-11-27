"use client";

import { useState } from "react";
import { Crosshair, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { geocodeAction } from "@/lib/actions/listings";
import type { GeocodeResult } from "@/lib/geo/geocode";

/** Address search (Nominatim, via a Server Action) plus "use my location". */
export function LocationSearch({ onPick }: { onPick: (r: GeocodeResult) => void }) {
  const t = useTranslations("listingForm");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  async function search() {
    if (query.trim().length < 3) return;
    setBusy(true);
    setResults(await geocodeAction(query));
    setBusy(false);
  }

  function useMyLocation() {
    setGeoError(null);
    if (!("geolocation" in navigator)) {
      setGeoError(t("errors.geolocation"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => onPick({ lat: pos.coords.latitude, lng: pos.coords.longitude, label: "", area: null }),
      () => setGeoError(t("errors.geolocation")),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <div className="space-y-2">
      <label htmlFor="location-search" className="text-sm font-medium">
        {t("findLocation")}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex flex-1 gap-2">
          <input
            id="location-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void search();
              }
            }}
            placeholder={t("searchPlaceholder")}
            className="h-11 min-w-0 flex-1 rounded-full border border-wl-border bg-wl-surface px-4 text-base outline-none focus-visible:border-wl-ink"
          />
          <Button type="button" variant="outline" className="h-11 rounded-full" onClick={search} disabled={busy} aria-label={t("search")}>
            <Search aria-hidden className="size-4" />
            <span className="hidden sm:inline">{t("search")}</span>
          </Button>
        </div>
        <Button type="button" variant="outline" className="h-11 rounded-full" onClick={useMyLocation}>
          <Crosshair aria-hidden className="size-4" />
          {t("useMyLocation")}
        </Button>
      </div>
      <p className="text-sm text-wl-ink-soft">{t("mapHint")}</p>
      <div aria-live="polite">
        {geoError ? <p className="text-sm text-wl-danger">{geoError}</p> : null}
        {results !== null ? (
          results.length === 0 ? (
            <p className="text-sm text-wl-ink-soft">{t("noResults")}</p>
          ) : (
            <ul className="divide-y divide-wl-border overflow-hidden rounded-xl border border-wl-border">
              {results.map((r) => (
                <li key={`${r.lat},${r.lng}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onPick(r);
                      setResults(null);
                    }}
                    className="block min-h-11 w-full px-4 py-2 text-left text-sm hover:bg-wl-chrome-soft"
                  >
                    {r.label}
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : null}
      </div>
    </div>
  );
}
