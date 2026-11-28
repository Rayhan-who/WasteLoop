import { Landmark } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * Payment methods coming to the wallet: bKash, SSLCommerz and bank transfer.
 *
 * These are brand-coloured wordmark badges, not the providers' logo artwork
 * (which is trademarked and comes from each provider's merchant brand kit
 * once an integration is signed). The brand hex values are the providers'
 * own colours, so they are an intentional exception to the wl-* palette.
 */
export function BkashMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-9 items-center rounded-xl bg-[#E2136E] px-3 font-display text-base font-extrabold tracking-tight text-[#FFFFFF]", className)}>
      bKash
    </span>
  );
}

export function SslcommerzMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex h-9 items-center rounded-xl border border-[#D7E3F4] bg-[#FFFFFF] px-3 font-display text-sm font-extrabold tracking-wide", className)}>
      <span className="text-[#0B4DA2]">SSL</span>
      <span className="text-[#B35A00]">COMMERZ</span>
    </span>
  );
}

export function BankMark({ className, label }: { className?: string; label: string }) {
  return (
    <span className={cn("inline-flex h-9 items-center gap-1.5 rounded-xl border border-wl-border bg-wl-surface px-3 text-sm font-semibold text-wl-ink", className)}>
      <Landmark aria-hidden className="size-4 text-wl-ink-soft" />
      {label}
    </span>
  );
}

/** The three methods with a "coming soon" note. */
export function PaymentMethods({ className, tone = "light" }: { className?: string; tone?: "light" | "dark" }) {
  const t = useTranslations("wallet");
  return (
    <div className={cn("space-y-2", className)}>
      <p className={cn("text-xs", tone === "dark" ? "text-wl-on-inverse-dim" : "text-wl-ink-soft")}>{t("methodsSoon")}</p>
      <ul className="flex flex-wrap items-center gap-2" aria-label={t("methodsLabel")}>
        <li>
          <BkashMark />
        </li>
        <li>
          <SslcommerzMark />
        </li>
        <li>
          <BankMark label={t("bank")} />
        </li>
      </ul>
    </div>
  );
}
