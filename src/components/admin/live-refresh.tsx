"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * "Live" indicator for the admin dashboard: re-fetches the server-rendered
 * figures every 30 seconds (and on demand), and says how fresh they are.
 * Pauses while the tab is hidden, so idle tabs cost nothing.
 */
export function LiveRefresh({ renderedAt }: { renderedAt: string }) {
  const t = useTranslations("admin.mission");
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [now, setNow] = useState(() => new Date(renderedAt));

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 5000);
    const refresh = setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, 30_000);
    return () => {
      clearInterval(tick);
      clearInterval(refresh);
    };
  }, [router]);

  return (
    <div className="flex items-center gap-3">
      <span className="inline-flex items-center gap-2 rounded-full border border-wl-on-inverse/15 bg-wl-on-inverse/5 px-3 py-1.5 text-xs font-semibold tracking-wide text-wl-lime">
        <span className="relative flex size-2">
          <span aria-hidden className="absolute inline-flex size-full animate-ping rounded-full bg-wl-lime opacity-60" />
          <span className="relative inline-flex size-2 rounded-full bg-wl-lime" />
        </span>
        {t("live")}
      </span>
      <span className="text-xs text-wl-on-inverse-dim" aria-live="polite">
        {t("updated", { when: format.relativeTime(new Date(renderedAt), now) })}
      </span>
      <button
        type="button"
        onClick={() => startTransition(() => router.refresh())}
        className="inline-flex size-9 items-center justify-center rounded-full border border-wl-on-inverse/15 text-wl-on-inverse hover:bg-wl-on-inverse/10"
        aria-label={t("refresh")}
      >
        <RefreshCw aria-hidden className={cn("size-4", pending && "animate-spin")} />
      </button>
    </div>
  );
}
