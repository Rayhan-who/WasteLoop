"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion, type Variants } from "motion/react";

/**
 * Entrance animations (premium redesign). Content fades and rises into place
 * when it first scrolls into view; children of <Stagger> follow one after
 * another. With "reduce motion" switched on, everything simply appears.
 */
const EASE = [0.22, 1, 0.36, 1] as const;

const item: Variants = {
  hidden: { opacity: 0, y: 18 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } },
};

export function Reveal({ children, className, delay = 0, as = "div" }: { children: ReactNode; className?: string; delay?: number; as?: "div" | "section" | "li" }) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  if (reduce) return <Tag className={className}>{children}</Tag>;
  return (
    <Tag
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.15 }}
      variants={{ hidden: item.hidden, show: { ...item.show, transition: { duration: 0.6, ease: EASE, delay } } }}
    >
      {children}
    </Tag>
  );
}

export function Stagger({ children, className, gap = 0.07, as = "div", label }: { children: ReactNode; className?: string; gap?: number; as?: "div" | "ul" | "section"; label?: string }) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  if (reduce)
    return (
      <Tag className={className} aria-label={label}>
        {children}
      </Tag>
    );
  return (
    <Tag
      className={className}
      aria-label={label}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, amount: 0.1 }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: gap } } }}
    >
      {children}
    </Tag>
  );
}

export function StaggerItem({ children, className, as = "div" }: { children: ReactNode; className?: string; as?: "div" | "li" }) {
  const Tag = motion[as];
  return (
    <Tag className={className} variants={item}>
      {children}
    </Tag>
  );
}
