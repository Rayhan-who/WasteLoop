import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const STEPS = ["requested", "accepted", "scheduled", "handedOver"] as const;

/** Where the exchange is: requested → accepted → time agreed → handed over. */
export function StatusSteps({ reached, stopped }: { reached: 0 | 1 | 2 | 3 | 4; stopped?: "declined" | "cancelled" | "withdrawn" }) {
  const t = useTranslations("exchange.steps");
  return (
    <div className="space-y-2">
      <ol className="grid grid-cols-4 gap-2" aria-label={t("label")}>
        {STEPS.map((s, i) => {
          const done = i < reached;
          return (
            <li key={s} aria-current={i === reached - 1 ? "step" : undefined} className="space-y-1.5">
              <span className={cn("block h-1.5 rounded-full", done ? (stopped ? "bg-wl-grey-300" : "bg-wl-lime-mark") : "bg-wl-grey-200")} />
              <span className={cn("flex items-center gap-1 text-xs sm:text-sm", done ? "text-wl-ink" : "text-wl-ink-muted")}>
                {done ? <Check aria-hidden className="size-3.5" /> : null}
                {t(s)}
              </span>
            </li>
          );
        })}
      </ol>
      {stopped ? <p className="text-sm text-wl-ink-soft">{t(`stopped.${stopped}`)}</p> : null}
    </div>
  );
}
