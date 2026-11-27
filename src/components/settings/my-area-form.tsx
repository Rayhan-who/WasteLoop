"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AreaPicker } from "@/components/map/area-picker";
import { Button } from "@/components/ui/button";
import { updateMyLocationAction } from "@/lib/actions/account";
import { reverseGeocodeAction } from "@/lib/actions/listings";
import type { LatLng } from "@/lib/geo/bounds";

/**
 * The user's area on the map: the default centre for "nearest first" in the
 * marketplace. Stored coarse (snapped to ~500 m), never as an exact point.
 */
export function MyAreaForm({ initial, initialLabel }: { initial: LatLng | null; initialLabel: string | null }) {
  const t = useTranslations("settings.area");
  const tc = useTranslations("common");
  const router = useRouter();
  const [point, setPoint] = useState<LatLng | null>(initial);
  const [label, setLabel] = useState<string | null>(initialLabel);
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();

  const save = () => {
    if (!point) return;
    startTransition(async () => {
      const result = await updateMyLocationAction({ lat: point.lat, lng: point.lng, label: label ?? undefined });
      if (!result.ok) {
        toast.error(t("saveFailed"));
        return;
      }
      setDirty(false);
      toast.success(t("saved"));
      router.refresh();
    });
  };

  return (
    <div className="space-y-4">
      <AreaPicker
        value={point}
        label={t("title")}
        onChange={(p, picked) => {
          setPoint(p);
          setDirty(true);
          if (picked?.area) setLabel(picked.area);
          else reverseGeocodeAction(p.lat, p.lng).then((a) => a && setLabel(a));
        }}
      />
      <p className="text-sm text-wl-ink-soft">{label ? t("current", { area: label }) : t("none")}</p>
      <Button type="button" variant="outline" className="rounded-full" onClick={save} disabled={!point || !dirty || pending}>
        {pending ? tc("saving") : t("save")}
      </Button>
    </div>
  );
}
