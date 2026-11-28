"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useFormatter, useTranslations } from "next-intl";
import { WASTE_STREAM_STYLES } from "@/lib/design/streams";
import type { WasteType } from "@/lib/domain";
import { cn } from "@/lib/utils";

const R = 64;
const STROKE = 18;
const C = 2 * Math.PI * R;
/** Surface-coloured gap between segments, in viewBox units (~2px at the rendered size). */
const GAP = 2.5;

/**
 * Waste by category as a ring. Colour carries identity only together with the
 * legend's icon and label (never colour alone); hovering or focusing a
 * segment or legend row shows its value in the centre; a table gives the same
 * numbers to screen readers.
 */
export function WasteDonut({ data }: { data: { type: WasteType; kg: number }[] }) {
  const t = useTranslations("dashboard.donut");
  const tStreams = useTranslations("streams");
  const format = useFormatter();
  const [active, setActive] = useState<WasteType | null>(null);
  const reduce = useReducedMotion();

  const total = data.reduce((s, d) => s + d.kg, 0);
  const kg = (v: number) => format.number(v, { maximumFractionDigits: v < 10 ? 1 : 0 });
  const focus = active ? data.find((d) => d.type === active) : null;

  let offset = 0;
  const segments = data.map((d) => {
    const len = (d.kg / total) * C;
    const seg = { ...d, dash: Math.max(0.5, len - (data.length > 1 ? GAP : 0)), offset };
    offset += len;
    return seg;
  });

  return (
    <div className="flex w-full flex-col items-center gap-6 sm:flex-row sm:items-center">
      <div className="relative size-44 shrink-0">
        <svg viewBox="0 0 160 160" className="size-full -rotate-90" aria-hidden>
          <circle cx="80" cy="80" r={R} fill="none" stroke="var(--wl-chrome-soft)" strokeWidth={STROKE} />
          {total > 0
            ? segments.map((s, i) => (
                <motion.circle
                  key={s.type}
                  // Each segment sweeps in, one after another.
                  initial={reduce ? false : { strokeDasharray: `0 ${C}` }}
                  animate={{ strokeDasharray: `${s.dash} ${C - s.dash}` }}
                  transition={{ duration: 0.9, delay: 0.15 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
                  cx="80"
                  cy="80"
                  r={R}
                  fill="none"
                  stroke={WASTE_STREAM_STYLES[s.type].hueVar}
                  strokeWidth={active === s.type ? STROKE + 4 : STROKE}
                  strokeDashoffset={-s.offset}
                  className="cursor-pointer transition-[stroke-width] duration-150"
                  opacity={active && active !== s.type ? 0.35 : 1}
                  onPointerEnter={() => setActive(s.type)}
                  onPointerLeave={() => setActive(null)}
                />
              ))
            : null}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center" aria-live="polite">
          <span className="text-2xl font-medium">{kg(focus ? focus.kg : total)}</span>
          <span className="max-w-24 text-xs leading-tight text-wl-ink-soft">{focus ? tStreams(focus.type) : t("centre")}</span>
        </div>
      </div>

      {total > 0 ? (
        <ul className={cn("grid w-full min-w-0 flex-1 gap-x-4 gap-y-3", data.length > 3 ? "grid-cols-2" : "grid-cols-1")}>
          {data.map((d) => {
            const style = WASTE_STREAM_STYLES[d.type];
            const Icon = style.icon;
            return (
              <li
                key={d.type}
                tabIndex={0}
                onPointerEnter={() => setActive(d.type)}
                onPointerLeave={() => setActive(null)}
                onFocus={() => setActive(d.type)}
                onBlur={() => setActive(null)}
                className={cn("rounded-lg p-1 outline-offset-2 transition-opacity", active && active !== d.type && "opacity-50")}
              >
                <span className="flex items-center gap-1.5 text-xs text-wl-ink-soft">
                  <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: style.hueVar }} />
                  <Icon aria-hidden className={cn("size-3.5 shrink-0", style.iconColor)} />
                  <span className="truncate">{tStreams(d.type)}</span>
                </span>
                <span className="mt-0.5 block text-sm font-medium">{t("kg", { kg: kg(d.kg) })}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-wl-ink-soft">{t("empty")}</p>
      )}

      <table className="sr-only">
        <caption>{t("title")}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.type}>
              <th scope="row">{tStreams(d.type)}</th>
              <td>{t("kg", { kg: kg(d.kg) })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
