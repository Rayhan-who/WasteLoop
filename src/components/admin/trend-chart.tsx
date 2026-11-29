"use client";

import { useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useFormatter, useTranslations } from "next-intl";

/**
 * One series over time, for the admin dashboard: an area (daily counts) or
 * columns (weekly counts). Lime marks on a zero baseline, a crosshair /
 * highlighted column with a tooltip on hover or arrow keys, and a hidden
 * table for screen readers. Single series, so no legend: the card names it.
 */
export function TrendChart({
  points,
  kind,
  caption,
  unit,
}: {
  points: { date: string; value: number }[];
  kind: "area" | "columns";
  caption: string;
  /** Which count this is, for the tooltip and the table ("12 sign-ups"). */
  unit: "signups" | "exchanges";
}) {
  const format = useFormatter();
  const tUnits = useTranslations("admin.mission.units");
  const valueLabel = (count: number) => tUnits(unit, { count, formatted: format.number(count) });
  const id = useId();
  const reduce = useReducedMotion();
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const W = 360;
  const H = 150;
  const PAD = { top: 14, right: 8, bottom: 20, left: 8 };
  const n = points.length;
  const peak = Math.max(1, ...points.map((p) => p.value));
  const innerW = W - PAD.left - PAD.right;
  const base = H - PAD.bottom;
  const y = (v: number) => PAD.top + (1 - v / (peak * 1.15)) * (base - PAD.top);
  const slot = innerW / n;
  const x = (i: number) => (kind === "area" ? PAD.left + (i * innerW) / Math.max(1, n - 1) : PAD.left + slot * i + slot / 2);

  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const shortLabel = (iso: string) => format.dateTime(day(iso), { day: "numeric", month: "short", timeZone: "UTC" });
  const longLabel = (iso: string) =>
    kind === "columns"
      ? format.dateTime(day(iso), { day: "numeric", month: "long", timeZone: "UTC" })
      : format.dateTime(day(iso), { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" });

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(n - 1).toFixed(1)},${base} L${x(0).toFixed(1)},${base} Z`;
  const ticks = [0, Math.floor((n - 1) / 2), n - 1];

  const pick = (clientX: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const rel = ((clientX - box.left) / box.width) * W;
    let best = 0;
    for (let i = 1; i < n; i++) if (Math.abs(x(i) - rel) < Math.abs(x(best) - rel)) best = i;
    setHover(best);
  };

  return (
    <div className="relative">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-pan-y outline-none"
        role="img"
        aria-label={caption}
        tabIndex={0}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? n) - 1));
        }}
      >
        <defs>
          <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--wl-lime-mark)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--wl-lime-mark)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.5, 1].map((f) => (
          <line key={f} x1={PAD.left} x2={W - PAD.right} y1={y(peak * f)} y2={y(peak * f)} stroke="var(--wl-border)" strokeDasharray="2 4" strokeWidth="1" />
        ))}
        <line x1={PAD.left} x2={W - PAD.right} y1={base} y2={base} stroke="var(--wl-border)" strokeWidth="1" />

        {kind === "area" ? (
          <>
            <motion.path d={area} fill={`url(#${id}-fill)`} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.5 }} />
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
                <line x1={x(hover)} x2={x(hover)} y1={PAD.top - 4} y2={base} stroke="var(--wl-ink-muted)" strokeDasharray="3 3" />
                <circle cx={x(hover)} cy={y(points[hover].value)} r="4.5" fill="var(--wl-lime-mark)" stroke="var(--wl-surface)" strokeWidth="2" />
              </>
            ) : null}
          </>
        ) : (
          points.map((p, i) => {
            const w = Math.max(4, slot - 6);
            const top = y(p.value);
            const h = Math.max(p.value > 0 ? 3 : 1, base - top);
            return (
              <motion.rect
                key={p.date}
                x={x(i) - w / 2}
                width={w}
                rx={4}
                fill="var(--wl-lime-mark)"
                opacity={hover === null || hover === i ? (p.value > 0 ? 1 : 0.3) : 0.45}
                initial={reduce ? false : { y: base, height: 0 }}
                animate={{ y: base - h, height: h }}
                transition={{ duration: 0.7, delay: i * 0.04, ease: [0.22, 1, 0.36, 1] }}
              />
            );
          })
        )}

        {ticks.map((i) => (
          <text key={i} x={x(i)} y={H - 5} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-wl-ink-muted text-[10px]">
            {shortLabel(points[i].date)}
          </text>
        ))}
      </svg>

      {hover !== null ? (
        <div
          role="status"
          className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-wl-border bg-wl-surface px-2.5 py-1.5 text-xs whitespace-nowrap shadow-md"
          style={{ left: `${Math.min(85, Math.max(15, (x(hover) / W) * 100))}%` }}
        >
          <span className="text-wl-ink-soft">{longLabel(points[hover].date)}</span>
          <span className="block font-semibold">{valueLabel(points[hover].value)}</span>
        </div>
      ) : null}

      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {points.map((p) => (
            <tr key={p.date}>
              <th scope="row">{longLabel(p.date)}</th>
              <td>{valueLabel(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
