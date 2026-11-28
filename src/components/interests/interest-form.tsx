"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-alert";
import { AreaPicker } from "@/components/map/area-picker";
import { Button } from "@/components/ui/button";
import { createInterestAction } from "@/lib/actions/interests";
import type { FormErrorCode } from "@/lib/actions/result";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import { LISTING_OFFER_TYPES, WASTE_TYPES, type ListingOfferType, type WasteType } from "@/lib/domain";
import type { LatLng } from "@/lib/geo/bounds";
import { cn } from "@/lib/utils";

/** FR-4.3 create a saved interest: streams, offers, centre and radius. Empty selections mean "any". */
export function InterestForm({ initialCentre }: { initialCentre: LatLng | null }) {
  const t = useTranslations("interests");
  const tStreams = useTranslations("streams");
  const tOffer = useTranslations("offerTypes");
  const tc = useTranslations("common");
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [types, setTypes] = useState<WasteType[]>([]);
  const [offers, setOffers] = useState<ListingOfferType[]>([]);
  const [radius, setRadius] = useState(10);
  const [centre, setCentre] = useState<LatLng | null>(initialCentre);
  const [error, setError] = useState<FormErrorCode | null>(null);
  const [locationMissing, setLocationMissing] = useState(false);
  const [pending, startTransition] = useTransition();

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const submit = () => {
    setError(null);
    if (!centre) {
      setLocationMissing(true);
      return;
    }
    startTransition(async () => {
      const result = await createInterestAction({ label, wasteTypes: types, offerTypes: offers, maxDistanceKm: radius, lat: centre.lat, lng: centre.lng });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(t("savedToast"));
      router.push("/interests");
      router.refresh();
    });
  };

  const box = (on: boolean) =>
    cn(
      "flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-2 px-3 text-sm",
      "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wl-ink",
      on ? "border-wl-ink bg-wl-chrome-soft font-medium" : "border-wl-border hover:border-wl-grey-300",
    );

  return (
    <div className="mx-auto max-w-3xl space-y-6 rounded-3xl border border-wl-border bg-wl-surface p-5 sm:p-8">
      <FormError code={error} />

      <div className="space-y-1.5">
        <label htmlFor="interest-name" className="text-sm font-medium">
          {t("name")} <span className="font-normal text-wl-ink-muted">({tc("optional")})</span>
        </label>
        <input
          id="interest-name"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={80}
          placeholder={t("namePlaceholder")}
          className="h-11 w-full rounded-xl border border-wl-border bg-wl-surface px-3 text-base outline-none focus-visible:border-wl-ink"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("streams")}</legend>
        <p className="text-sm text-wl-ink-soft">{t("emptyMeansAny")}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {WASTE_TYPES.map((type) => {
            const Icon = WASTE_STREAM_STYLES[type].icon;
            return (
              <label key={type} className={box(types.includes(type))}>
                <input type="checkbox" className="sr-only" checked={types.includes(type)} onChange={() => setTypes((l) => toggle(l, type))} />
                <Icon aria-hidden className={cn("size-5 shrink-0", WASTE_STREAM_STYLES[type].iconColor)} />
                {tStreams(type)}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("offers")}</legend>
        <div className="flex flex-wrap gap-2">
          {LISTING_OFFER_TYPES.map((o) => (
            <label key={o} className={box(offers.includes(o))}>
              <input type="checkbox" className="sr-only" checked={offers.includes(o)} onChange={() => setOffers((l) => toggle(l, o))} />
              {tOffer(o)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <label htmlFor="interest-radius" className="flex items-center justify-between text-sm font-medium">
          {t("radius")}
          <span className="rounded-full bg-wl-chrome-soft px-3 py-1">{t("radiusValue", { km: radius })}</span>
        </label>
        <input
          id="interest-radius"
          type="range"
          min={1}
          max={50}
          step={1}
          value={radius}
          onChange={(e) => setRadius(Number(e.target.value))}
          className="h-11 w-full accent-wl-ink"
        />
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">{t("centre")}</p>
        <AreaPicker
          value={centre}
          onChange={(p) => {
            setCentre(p);
            setLocationMissing(false);
          }}
          label={t("centre")}
        />
        <p aria-live="polite" className="text-sm text-wl-danger">
          {locationMissing ? t("needsLocation") : null}
        </p>
      </div>

      <div className="flex justify-end border-t border-wl-border pt-5">
        <Button size="lg" className="h-12 rounded-full px-8" onClick={submit} disabled={pending}>
          {pending ? tc("saving") : t("save")}
        </Button>
      </div>
    </div>
  );
}
