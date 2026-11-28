"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MapPin, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { LocationSearch } from "@/components/map/location-search";
import { Button } from "@/components/ui/button";
import { updateMyLocationAction } from "@/lib/actions/account";
import { reverseGeocodeAction } from "@/lib/actions/listings";
import { marketplaceHref, type MarketplaceFilters } from "@/lib/listings/filters";

/**
 * "Near …" control for the marketplace (FR-4.2): where distances are measured
 * from. Use the device location or search an area for this search, or save
 * it as the user's area so it becomes the default.
 */
export function LocationBar({
  filters,
  centre,
}: {
  filters: MarketplaceFilters;
  centre: { lat: number; lng: number; label: string | null; source: "page" | "profile" } | null;
}) {
  const t = useTranslations("market.location");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const go = (lat: number, lng: number, near: string | null) => {
    setOpen(false);
    router.push(marketplaceHref(filters, { lat, lng, near: near ?? undefined, sort: filters.sort }));
  };

  const saveAsMyArea = () => {
    if (!centre) return;
    startTransition(async () => {
      const label = centre.label ?? (await reverseGeocodeAction(centre.lat, centre.lng));
      const result = await updateMyLocationAction({ lat: centre.lat, lng: centre.lng, label: label ?? undefined });
      if (!result.ok) {
        toast.error(t("saveFailed"));
        return;
      }
      toast.success(t("saved"));
      router.push(marketplaceHref(filters, { lat: undefined, lng: undefined, near: undefined }));
      router.refresh();
    });
  };

  const label = centre
    ? centre.source === "profile"
      ? t("nearSaved", { area: centre.label ?? t("yourArea") })
      : t("nearPicked", { area: centre.label ?? t("chosenPoint") })
    : t("noLocation");

  return (
    <div className="space-y-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <MapPin aria-hidden className="size-5 shrink-0 text-wl-ink-soft" />
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-medium">{label}</span>
          {!centre ? <span className="block text-wl-ink-soft">{t("noLocationHint")}</span> : null}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" className="h-10 rounded-full px-4" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            {centre ? t("change") : t("set")}
          </Button>
          {centre?.source === "page" ? (
            <>
              <Button type="button" variant="outline" size="sm" className="h-10 rounded-full px-4" onClick={saveAsMyArea} disabled={pending}>
                {t("saveAsMine")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-10 rounded-full px-3"
                onClick={() => router.push(marketplaceHref(filters, { lat: undefined, lng: undefined, near: undefined }))}
                aria-label={t("clear")}
              >
                <X aria-hidden className="size-4" />
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {open ? (
        <LocationSearch
          onPick={(r) => {
            if (r.label) {
              go(r.lat, r.lng, r.area ?? r.label.split(",").slice(0, 2).join(",").trim());
            } else {
              // From "use my location": look up a friendly area name.
              reverseGeocodeAction(r.lat, r.lng).then((area) => go(r.lat, r.lng, area ?? t("currentLocation")));
            }
          }}
        />
      ) : null}
    </div>
  );
}
