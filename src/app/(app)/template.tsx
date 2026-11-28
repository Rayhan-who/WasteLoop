"use client";

import { motion, useReducedMotion } from "motion/react";

/**
 * Page transition for the signed-in app: a template re-mounts on every
 * navigation, so each page fades and rises in. Skipped with reduced motion.
 */
export default function AppTemplate({ children }: { children: React.ReactNode }) {
  const reduce = useReducedMotion();
  if (reduce) return <>{children}</>;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}
