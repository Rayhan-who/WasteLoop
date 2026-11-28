"use client";

import { useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useFormatter, useTranslations } from "next-intl";

const W = 320;
const H = 150;
const PAD = { top: 16, right: 10, bottom: 22, left: 10 };

/**
 * Kilograms diverted per month, one series: a 2px lime line over a soft
 * gradient, anchored to a zero baseline. Hover (or arrow keys) moves a
 * crosshair with a tooltip; a hidden table carries the numbers for screen
 * readers. Single series, so no legend: the card title names it.
 */
export function MonthlyArea({ points }: { points: { month: string; kg: number }[] }) {
  const t = useTranslations("dashboard.monthly");
  const format = useFormatter();
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const reduce = useReducedMotion();

  const months = points.map((p) => new Date(p.month));
  const peak = Math.max(1, ...points.map((p) => p.kg));
  const x = (i: number) => PAD.left + (i * (W - PAD.left - PAD.right)) / Math.max(1, points.length - 1);
  const y = (v: number) => PAD.top + (1 - v / (peak * 1.15)) * (H - PAD.top - PAD.bottom);
  const base = H - PAD.bottom;

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.kg).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z`;
  const kg = (v: number) => format.number(v, { maximumFractionDigits: v < 10 ? 1 : 0 });
  const label = (i: number) => format.dateTime(months[i], { month: "short", timeZone: "UTC" });

  const pick = (clientX: number) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const rel = ((clientX - box.left) / box.width) * W;
    let best = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(i) - rel) < Math.abs(x(best) - rel)) best = i;
    setHover(best);
  };

  return (
    <div className="relative">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-pan-y outline-none"
        role="img"
        aria-label={t("aria", { kg: kg(points.reduce((s, p) => s + p.kg, 0)) })}
        tabIndex={0}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setHover((h) => Math.min(points.length - 1, (h ?? -1) + 1));
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? points.length) - 1));
        }}
      >
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--wl-lime-mark)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--wl-lime-mark)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1={PAD.left} x2={W - PAD.right} y1={base} y2={base} stroke="var(--wl-border)" strokeWidth="1" />
        <motion.path d={area} fill={`url(#${id}-fill)`} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.6 }} />
        <motion.path
          d={line}
          fill="none"
          stroke="var(--wl-lime-mark)"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.2, ease: [0.22, 1, 0.36, 1] }}
        />
        {hover !== null ? (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top - 6} y2={base} stroke="var(--wl-ink-muted)" strokeWidth="1" strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(points[hover].kg)} r="5" fill="var(--wl-lime-mark)" stroke="var(--wl-surface)" strokeWidth="2" />
          </>
        ) : null}
        {points.map((p, i) => (
          <text key={p.month} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"} className="fill-wl-ink-muted text-[10px]">
            {label(i)}
          </text>
        ))}
      </svg>

      {hover !== null ? (
        <div
          role="status"
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-wl-border bg-wl-surface px-2.5 py-1.5 text-xs shadow-md"
          style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}
        >
          <span className="text-wl-ink-soft">{format.dateTime(months[hover], { month: "long", year: "numeric", timeZone: "UTC" })}</span>
          <span className="block font-medium">{t("kg", { kg: kg(points[hover].kg) })}</span>
        </div>
      ) : null}

      <table className="sr-only">
        <caption>{t("title")}</caption>
        <tbody>
          {points.map((p, i) => (
            <tr key={p.month}>
              <th scope="row">{format.dateTime(months[i], { month: "long", year: "numeric", timeZone: "UTC" })}</th>
              <td>{t("kg", { kg: kg(p.kg) })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
