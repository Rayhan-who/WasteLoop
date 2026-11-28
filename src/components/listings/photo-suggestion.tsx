"use client";

import { Check, CircleHelp, Loader2, Sparkles, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { Suggestion } from "@/lib/actions/listings";
import { WASTE_TYPES, type WasteType } from "@/lib/domain";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import type { Verdict as VisionVerdict } from "@/lib/ml/clip/score";
import { cn } from "@/lib/utils";

export type PhotoCheck = "idle" | "checking" | "done";

const isStream = (v: VisionVerdict): v is WasteType => (WASTE_TYPES as readonly string[]).includes(v);

/**
 * FR-3.6 suggestion card under the photo uploader. It only ever offers a
 * category: nothing is selected until the provider taps "Use this" or picks
 * a category themselves (SRS §4.8: advisory and human-overridable).
 */
export function PhotoSuggestion({
  check,
  suggestion,
  selected,
  onUse,
}: {
  check: PhotoCheck;
  suggestion: Suggestion<VisionVerdict>;
  selected: WasteType | undefined;
  onUse: (type: WasteType) => void;
}) {
  const t = useTranslations("listingForm.photoAi");
  const tStreams = useTranslations("streams");

  if (check === "idle") return null;
  if (check === "checking") {
    return (
      <p role="status" className="flex items-center gap-2 rounded-xl bg-wl-chrome-soft p-3 text-sm">
        <Loader2 aria-hidden className="size-4 animate-spin" />
        {t("checking")}
      </p>
    );
  }
  if (!suggestion) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-xl bg-wl-chrome-soft p-3 text-sm text-wl-ink-soft">
        <CircleHelp aria-hidden className="size-4 shrink-0" />
        {t("failed")}
      </p>
    );
  }

  const verdict = suggestion.value;
  if (!isStream(verdict)) {
    const notSupported = verdict === "not_supported";
    return (
      <div role="status" className="flex items-start gap-3 rounded-xl border border-wl-border bg-wl-surface p-3 text-sm">
        {notSupported ? <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-wl-pending-text" /> : <CircleHelp aria-hidden className="mt-0.5 size-4 shrink-0" />}
        <div className="space-y-0.5">
          <p className="font-medium">{notSupported ? t("notSupportedTitle") : t("unclearTitle")}</p>
          <p className="text-wl-ink-soft">{notSupported ? t("notSupportedBody", { items: suggestion.explanation }) : t("unclearBody")}</p>
        </div>
      </div>
    );
  }

  const style = WASTE_STREAM_STYLES[verdict];
  const Icon = style.icon;
  const applied = selected === verdict;
  return (
    <div role="status" className="space-y-3 rounded-xl border border-wl-border bg-wl-surface p-3 text-sm">
      <div className="flex items-start gap-3">
        <Sparkles aria-hidden className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-wl-ink-soft">{t("sees", { items: suggestion.explanation })}</p>
          <p className="flex flex-wrap items-center gap-2">
            <span>{t("suggested")}</span>
            <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium", style.tint, style.text)}>
              <Icon aria-hidden className={cn("size-4", style.iconColor)} />
              {tStreams(verdict)}
            </span>
            <span className="text-xs text-wl-ink-muted">{t(suggestion.confidence >= 0.8 ? "sure" : "fairlySure")}</span>
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {applied ? (
          <span className="inline-flex items-center gap-1 text-wl-success">
            <Check aria-hidden className="size-4" />
            {t("applied")}
          </span>
        ) : (
          <Button type="button" size="sm" className="rounded-full" onClick={() => onUse(verdict)}>
            {t("use")}
          </Button>
        )}
        <span className="text-xs text-wl-ink-muted">{t("youDecide")}</span>
      </div>
    </div>
  );
}
