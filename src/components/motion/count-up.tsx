"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useInView, useReducedMotion } from "motion/react";
import { useFormatter } from "next-intl";

/**
 * A number that counts up from zero when it scrolls into view, formatted in
 * the reader's language (Bangla digits in bn). Screen readers get the final
 * value immediately; reduced motion shows it without animating.
 */
export function CountUp({ value, decimals, suffix = "", className }: { value: number; decimals?: number; suffix?: string; className?: string }) {
  const format = useFormatter();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(0);
  const digits = decimals ?? (value < 10 && value % 1 !== 0 ? 1 : 0);

  useEffect(() => {
    if (!inView || reduce) return;
    const controls = animate(0, value, { duration: 1.2, ease: [0.22, 1, 0.36, 1], onUpdate: setShown });
    return () => controls.stop();
  }, [inView, reduce, value]);

  const fmt = (v: number) => format.number(v, { maximumFractionDigits: digits, minimumFractionDigits: 0 }) + suffix;
  return (
    <span ref={ref} className={className}>
      <span aria-hidden>{fmt(reduce ? value : shown)}</span>
      <span className="sr-only">{fmt(value)}</span>
    </span>
  );
}
