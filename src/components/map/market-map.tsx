"use client";

import "leaflet/dist/leaflet.css";
import { useMemo } from "react";
import Link from "next/link";
import L from "leaflet";
import { Circle, CircleMarker, MapContainer, Marker, Popup, TileLayer } from "react-leaflet";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import type { WasteType } from "@/lib/domain";
import { DHAKA_CENTRE } from "@/lib/geo/bounds";

export type MapListing = {
  id: string;
  title: string;
  wasteType: WasteType;
  lat: number;
  lng: number;
  /** Already formatted, e.g. "Free" or "৳500". */
  offer: string;
  area: string;
  streamLabel: string;
};

/**
 * Marketplace map view (FR-4.4). Pins sit on the COARSE public point (never
 * the exact address). Each pin carries its stream's colour AND a letter, so
 * streams stay distinguishable without colour (§7.5 rule 2). Several listings
 * from one place share a grid cell; small offsets keep them clickable.
 */
function pinFor(type: WasteType): L.DivIcon {
  const s = WASTE_STREAM_STYLES[type];
  return L.divIcon({
    className: "",
    html: `<span style="background:${s.tintVar};color:${s.hueVar};border-color:${s.hueVar}" class="flex size-8 items-center justify-center rounded-full border-2 text-sm font-medium shadow-md">${s.pinLetter}</span>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
  });
}

export default function MarketMap({
  listings,
  centre,
  radiusKm,
  label,
  viewLabel,
}: {
  listings: MapListing[];
  centre: { lat: number; lng: number } | null;
  radiusKm?: number;
  label: string;
  /** Text of the "view listing" link inside popups. */
  viewLabel: string;
}) {
  const icons = useMemo(
    () => Object.fromEntries((Object.keys(WASTE_STREAM_STYLES) as WasteType[]).map((t) => [t, pinFor(t)])) as Record<WasteType, L.DivIcon>,
    [],
  );

  // Spread listings that share the same coarse cell in a small ring.
  const placed = useMemo(() => {
    const seen = new Map<string, number>();
    return listings.map((l) => {
      const key = `${l.lat.toFixed(4)},${l.lng.toFixed(4)}`;
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      if (n === 0) return l;
      const angle = n * 2.4;
      const r = 0.0009 * Math.ceil(n / 6);
      return { ...l, lat: l.lat + r * Math.sin(angle), lng: l.lng + r * Math.cos(angle) };
    });
  }, [listings]);

  const start = centre ?? (listings[0] ? { lat: listings[0].lat, lng: listings[0].lng } : DHAKA_CENTRE);

  return (
    <div role="region" aria-label={label} className="relative z-0 h-[65vh] min-h-96 overflow-hidden rounded-2xl border border-wl-border">
      <MapContainer center={[start.lat, start.lng]} zoom={centre ? 13 : 12} scrollWheelZoom className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {centre ? (
          <>
            <CircleMarker center={[centre.lat, centre.lng]} radius={7} pathOptions={{ color: "#0A0A0A", fillColor: "#0A0A0A", fillOpacity: 1 }} />
            {radiusKm ? (
              <Circle center={[centre.lat, centre.lng]} radius={radiusKm * 1000} pathOptions={{ color: "#0A0A0A", weight: 1, fillOpacity: 0.04 }} />
            ) : null}
          </>
        ) : null}
        {placed.map((l) => (
          <Marker key={l.id} position={[l.lat, l.lng]} icon={icons[l.wasteType]} title={l.title} alt={`${l.streamLabel}: ${l.title}`}>
            <Popup>
              <div className="space-y-1">
                <p className="text-xs">{l.streamLabel}</p>
                <p className="font-medium">{l.title}</p>
                <p className="text-xs">
                  {l.area} · {l.offer}
                </p>
                <Link href={`/listings/${l.id}`} className="inline-block pt-1 font-medium underline">
                  {viewLabel}
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
