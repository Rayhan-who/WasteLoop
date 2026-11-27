"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";
import type { LatLng } from "@/lib/geo/bounds";
import type { GeocodeResult } from "@/lib/geo/geocode";
import { LocationSearch } from "./location-search";

const LocationPicker = dynamic(() => import("./location-picker"), {
  ssr: false,
  loading: () => <Skeleton className="h-72 rounded-2xl bg-wl-chrome-soft sm:h-80" />,
});

/** Search + "use my location" + map pin, for choosing an area (interests, the user's own area). */
export function AreaPicker({
  value,
  onChange,
  label,
}: {
  value: LatLng | null;
  onChange: (point: LatLng, picked?: GeocodeResult) => void;
  label: string;
}) {
  const t = useTranslations("listingForm");
  return (
    <div className="space-y-3">
      <LocationSearch onPick={(r) => onChange({ lat: r.lat, lng: r.lng }, r)} />
      <LocationPicker value={value} onChange={(p) => onChange(p)} label={label} />
      <p className="text-xs text-wl-ink-muted">{t("mapHint")}</p>
    </div>
  );
}
