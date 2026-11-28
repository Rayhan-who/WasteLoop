"use client";

import { Leaf, Recycle, Store, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { CountUp } from "@/components/motion/count-up";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import { WASTE_TYPES } from "@/lib/domain";
import { cn } from "@/lib/utils";

/**
 * The login hero illustration (premium redesign): a lime globe with the six
 * waste streams orbiting it, and floating chips with live WasteLoop numbers.
 * Pure SVG/CSS, crisp at any size; every motion stops with reduced motion.
 */
export function AuthScene({ kg, live, handovers }: { kg: number; live: number; handovers: number }) {
  const t = useTranslations("auth.scene");
  const tStreams = useTranslations("streams");
  const n = WASTE_TYPES.length;

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[46rem]" aria-hidden>
      {/* soft glow */}
      <div className="absolute inset-[12%] rounded-full bg-wl-lime/40 blur-3xl dark:bg-wl-lime/20" />

      {/* dashed orbit rings */}
      <div className="absolute inset-[6%] animate-[wl-spin_80s_linear_infinite] rounded-full border border-dashed border-wl-lime-mark/40" />
      <div className="absolute inset-[22%] animate-[wl-spin-rev_60s_linear_infinite] rounded-full border border-dashed border-wl-lime-mark/30" />

      {/* globe */}
      <div className="absolute inset-[30%] flex items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_25%,var(--wl-lime)_0%,color-mix(in_oklch,var(--wl-lime-mark)_85%,black)_70%)] shadow-[0_30px_80px_-20px_color-mix(in_oklch,var(--wl-lime-mark)_70%,transparent)]">
        <div className="absolute inset-0 overflow-hidden rounded-full">
          <span className="absolute inset-y-0 -left-1/3 w-1/3 animate-shine bg-wl-on-inverse/25" />
        </div>
        <Recycle className="size-1/2 text-wl-on-lime/85" strokeWidth={1.4} />
      </div>

      {/* orbiting streams */}
      <div className="absolute inset-[6%] animate-[wl-spin_80s_linear_infinite]">
        {WASTE_TYPES.map((type, i) => {
          const style = WASTE_STREAM_STYLES[type];
          const Icon = style.icon;
          const angle = (i / n) * 2 * Math.PI - Math.PI / 2;
          return (
            <span
              key={type}
              className="absolute size-[15%] -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${50 + 50 * Math.cos(angle)}%`, top: `${50 + 50 * Math.sin(angle)}%` }}
            >
              <span
                title={tStreams(type)}
                className="flex size-full animate-[wl-spin-rev_80s_linear_infinite] items-center justify-center rounded-full border border-wl-border bg-wl-surface shadow-[var(--shadow-lift)]"
              >
                <Icon className={cn("size-1/2", style.iconColor)} strokeWidth={1.75} />
              </span>
            </span>
          );
        })}
      </div>

      {/* floating live chips */}
      <div className="absolute top-[6%] right-[2%] animate-float rounded-2xl border border-wl-border bg-wl-surface/90 p-3 shadow-[var(--shadow-lift)] backdrop-blur sm:right-0">
        <p className="flex items-center gap-2 text-xs text-wl-ink-soft">
          <span className="flex size-6 items-center justify-center rounded-full bg-wl-lime text-wl-on-lime">
            <Leaf className="size-3.5" />
          </span>
          {t("kg")}
        </p>
        <p className="mt-1 font-display text-2xl font-bold">
          <CountUp value={kg} /> <span className="text-sm font-semibold text-wl-ink-soft">kg</span>
        </p>
      </div>
      <div className="absolute bottom-[8%] left-[0%] animate-float-slow rounded-2xl border border-wl-border bg-wl-surface/90 p-3 shadow-[var(--shadow-lift)] backdrop-blur [animation-delay:-3s] sm:left-0">
        <p className="flex items-center gap-2 text-xs text-wl-ink-soft">
          <span className="flex size-6 items-center justify-center rounded-full bg-wl-inverse text-wl-on-inverse">
            <Store className="size-3.5" />
          </span>
          {t("live")}
        </p>
        <p className="mt-1 font-display text-2xl font-bold">
          <CountUp value={live} />
        </p>
      </div>
      <div className="absolute right-[4%] bottom-[4%] animate-float rounded-full border border-wl-border bg-wl-surface/90 px-3 py-2 shadow-[var(--shadow-lift)] backdrop-blur [animation-delay:-1.5s]">
        <p className="flex items-center gap-1.5 text-xs font-medium">
          <Zap className="size-3.5 text-wl-lime-text" />
          {t("handovers", { count: handovers })}
        </p>
      </div>
    </div>
  );
}
