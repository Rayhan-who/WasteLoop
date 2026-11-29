"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** A listing's permanent ID (WL-XXXXXX) with a copy button, so it can be quoted in a report or a call. */
export function ListingRef({ code, className, size = "md" }: { code: string; className?: string; size?: "sm" | "md" }) {
  const t = useTranslations("listing.ref");
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked: the code stays visible and selectable.
    }
  };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border border-wl-border bg-wl-surface pl-2.5 text-wl-ink-soft", size === "sm" ? "text-xs" : "text-sm", className)}>
      <span>{t("label")}</span>
      <span className="font-mono font-semibold tracking-wider text-wl-ink select-all">{code}</span>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? t("copied") : t("copy", { code })}
        className={cn("inline-flex items-center justify-center rounded-full hover:bg-wl-chrome-soft", size === "sm" ? "size-8" : "size-9")}
      >
        {copied ? <Check aria-hidden className="size-3.5 text-wl-lime-text" /> : <Copy aria-hidden className="size-3.5" />}
      </button>
      <span aria-live="polite" className="sr-only">
        {copied ? t("copied") : ""}
      </span>
    </span>
  );
}
