"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { BellPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createInterestAction } from "@/lib/actions/interests";
import type { ListingOfferType, WasteType } from "@/lib/domain";

/**
 * "Save this search" (FR-4.3): turns the current marketplace filters into a
 * saved interest, so the user hears about new matching listings (alerts are
 * delivered from milestone 9). Needs a location to measure distance from.
 */
export function SaveSearch({
  type,
  offer,
  radiusKm,
  centre,
  suggestedLabel,
}: {
  type?: WasteType;
  offer?: ListingOfferType;
  radiusKm?: number;
  centre: { lat: number; lng: number } | null;
  suggestedLabel: string;
}) {
  const t = useTranslations("interests");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState(suggestedLabel);
  const [pending, startTransition] = useTransition();
  const radius = radiusKm ?? 10;

  const save = () => {
    if (!centre) return;
    startTransition(async () => {
      const result = await createInterestAction({
        label,
        wasteTypes: type ? [type] : [],
        offerTypes: offer ? [offer] : [],
        maxDistanceKm: radius,
        lat: centre.lat,
        lng: centre.lng,
      });
      if (!result.ok) {
        toast.error(t("saveFailed"));
        return;
      }
      setOpen(false);
      toast.success(t("savedToast"));
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="h-10 rounded-full px-4">
          <BellPlus aria-hidden className="size-4" />
          {t("saveSearch")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{t("saveSearchTitle")}</DialogTitle>
          <DialogDescription>{centre ? t("saveSearchBody", { km: radius }) : t("needsLocation")}</DialogDescription>
        </DialogHeader>
        {centre ? (
          <div className="space-y-1.5">
            <label htmlFor="interest-label" className="text-sm font-medium">
              {t("name")}
            </label>
            <input
              id="interest-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={80}
              className="h-11 w-full rounded-xl border border-wl-border bg-wl-surface px-3 text-base outline-none focus-visible:border-wl-ink"
            />
          </div>
        ) : null}
        <DialogFooter className="gap-2">
          <Button variant="outline" asChild>
            <Link href="/interests">{t("manage")}</Link>
          </Button>
          {centre ? (
            <Button onClick={save} disabled={pending}>
              {pending ? tc("saving") : t("save")}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
