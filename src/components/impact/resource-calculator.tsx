"use client";

import { useId, useState } from "react";
import { Calculator, Cloud, Flame, Fuel, GlassWater, Newspaper, Recycle, Sprout, Utensils, Zap, type LucideIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { QUANTITY_UNITS, WASTE_TYPES, type QuantityUnit, type WasteType } from "@/lib/domain";
import { toKg } from "@/lib/impact/conversion";
import { co2eAvoided, estimatePathways, type Resource } from "@/lib/impact/resources";
import { cn } from "@/lib/utils";

const ICONS: Record<Resource, LucideIcon> = {
  meals: Utensils,
  biogas: Flame,
  electricity: Zap,
  lpgCylinders: Flame,
  compost: Sprout,
  recycledPlastic: Recycle,
  recycledPaper: Newspaper,
  recycledGlassMetal: GlassWater,
  biodiesel: Fuel,
};

/**
 * Resource calculator for organisations: pick a waste stream and an amount,
 * see what each recovery pathway could produce. Pure client-side arithmetic
 * over src/lib/impact/resources.ts; nothing is saved.
 */
export function ResourceCalculator({ myTotals }: { myTotals: Partial<Record<WasteType, number>> }) {
  const t = useTranslations("impact.calc");
  const tStreams = useTranslations("streams");
  const tUnits = useTranslations("impact.units");
  const tRes = useTranslations("impact.resources");
  const tPath = useTranslations("impact.pathways");
  const format = useFormatter();
  const id = useId();

  const firstOwn = WASTE_TYPES.find((w) => (myTotals[w] ?? 0) > 0);
  const [type, setType] = useState<WasteType>(firstOwn ?? "edible_food");
  const [amount, setAmount] = useState<string>(firstOwn ? String(Math.round(myTotals[firstOwn] ?? 0)) : "100");
  const [unit, setUnit] = useState<QuantityUnit>("kg");

  const value = Number(amount.replace(",", "."));
  const valid = Number.isFinite(value) && value > 0 && value <= 10_000_000;
  const kg = valid ? toKg(value, unit, type) : 0;
  const pathways = estimatePathways(type, kg);
  const co2 = co2eAvoided(type, kg);
  const n = (v: number) => format.number(v, { maximumFractionDigits: v < 10 ? 2 : 0 });
  const own = WASTE_TYPES.filter((w) => (myTotals[w] ?? 0) > 0);

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-4 wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
      <div className="flex items-start gap-3">
        <Calculator aria-hidden className="mt-0.5 size-6 shrink-0 text-wl-success" />
        <div>
          <h2 id={`${id}-title`} className="text-lg font-medium">
            {t("title")}
          </h2>
          <p className="text-sm text-wl-ink-soft">{t("subtitle")}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t("stream")}</span>
          <select value={type} onChange={(e) => setType(e.target.value as WasteType)} className="h-11 w-full rounded-xl border border-wl-border bg-wl-surface px-3 text-base">
            {WASTE_TYPES.map((w) => (
              <option key={w} value={w}>
                {tStreams(w)}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t("amount")}</span>
          <input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-invalid={!valid}
            aria-describedby={!valid ? `${id}-err` : undefined}
            className="h-11 w-full rounded-xl border border-wl-border bg-wl-surface px-3 text-base"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t("unit")}</span>
          <select value={unit} onChange={(e) => setUnit(e.target.value as QuantityUnit)} className="h-11 w-full rounded-xl border border-wl-border bg-wl-surface px-3 text-base">
            {QUANTITY_UNITS.map((u) => (
              <option key={u} value={u}>
                {tUnits(u)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!valid ? (
        <p id={`${id}-err`} className="text-sm text-wl-danger">
          {t("invalid")}
        </p>
      ) : null}

      {own.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-wl-ink-soft">{t("useMine")}</span>
          {own.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => {
                setType(w);
                setUnit("kg");
                setAmount(String(Math.round((myTotals[w] ?? 0) * 10) / 10));
              }}
              className="min-h-9 rounded-full border border-wl-border px-3 hover:border-wl-ink"
            >
              {t("mineChip", { stream: tStreams(w), kg: n(myTotals[w] ?? 0) })}
            </button>
          ))}
        </div>
      ) : null}

      <div aria-live="polite" className="space-y-3">
        {unit !== "kg" && valid ? <p className="text-sm text-wl-ink-soft">{t("asKg", { kg: n(kg) })}</p> : null}
        <ul className="grid gap-3 md:grid-cols-2">
          {pathways.map((p, i) => (
            <li key={p.pathway} className={cn("space-y-3 rounded-xl border p-4", i === 0 ? "border-wl-success bg-wl-success-tint" : "border-wl-border")}>
              <div>
                <p className="font-medium">
                  {tPath(`${p.pathway}.title`)}
                  {i === 0 && pathways.length > 1 ? <span className="ml-2 rounded-full bg-wl-surface px-2 py-0.5 text-xs font-normal">{t("bestUse")}</span> : null}
                </p>
                <p className="text-sm text-wl-ink-soft">{tPath(`${p.pathway}.hint`)}</p>
              </div>
              <ul className="space-y-2">
                {p.outputs.map((o, j) => {
                  const Icon = ICONS[o.resource];
                  return (
                    <li key={o.resource} className="flex items-center gap-3">
                      <Icon aria-hidden className="size-5 shrink-0 text-wl-ink-soft" />
                      <span className="flex-1 text-sm">
                        {j > 0 && p.pathway === "digestion" && o.resource === "lpgCylinders" ? <span className="text-wl-ink-muted">{t("or")} </span> : null}
                        {tRes(`${o.resource}.label`)}
                      </span>
                      <span className="text-right">
                        <span className="text-lg font-medium">{n(o.amount)}</span> <span className="text-sm text-wl-ink-soft">{tRes(`${o.resource}.unit`)}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
        <p className="flex items-center gap-2 text-sm">
          <Cloud aria-hidden className="size-5 text-wl-success" />
          {t("co2", { kg: n(co2) })}
        </p>
        <p className="text-xs text-wl-ink-muted">{t("disclaimer")}</p>
      </div>
    </section>
  );
}
