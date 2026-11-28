import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, dirname } from "node:path";

/**
 * Finds every top-level message namespace that code running in the browser
 * can read: "use client" modules plus everything they import (transitively).
 * Used to check src/i18n/client-namespaces.ts, so trimming the messages sent
 * to the browser can never drop a namespace a client component needs.
 */
const SRC = resolve("src");
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((f) => {
    const p = join(d, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
  });

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(cand) && statSync(cand).isFile()) return cand;
  }
  return null;
}

/** t("group.key") / t.has("group.key") / t(`group.${x}`) on a root translator. */
const ROOT_KEY = /(?<![\w.$])t(?:\.has)?\(\s*["'`]([a-zA-Z]+)\./g;

export function clientNamespaces(): { namespaces: Set<string>; files: string[] } {
  const files = walk(SRC);
  const source = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
  const isClient = (f: string) => /^\s*["']use client["']/.test(source.get(f) ?? "");
  const seen = new Set<string>();
  const queue = files.filter(isClient);
  while (queue.length) {
    const f = queue.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const src = source.get(f) ?? "";
    // static imports only (type-only imports never reach the browser)
    for (const m of src.matchAll(/^import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)) {
      const target = resolveImport(f, m[1]);
      if (target && !seen.has(target)) queue.push(target);
    }
  }
  const namespaces = new Set<string>();
  for (const f of seen) {
    const src = source.get(f) ?? "";
    for (const m of src.matchAll(/useTranslations\(\s*["'`]([a-zA-Z]+)/g)) namespaces.add(m[1]);
    // A root translator (useTranslations()) reads "group.key": collect the groups it uses.
    if (/useTranslations\(\s*\)/.test(src)) {
      for (const m of src.matchAll(ROOT_KEY)) namespaces.add(m[1]);
    }
  }
  return { namespaces, files: [...seen] };
}
