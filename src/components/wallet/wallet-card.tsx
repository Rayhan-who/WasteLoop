import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { CountUp } from "@/components/motion/count-up";
import { cn } from "@/lib/utils";
import { PaymentMethods } from "./payment-methods";

/**
 * The wallet card (dashboard and /wallet): a dark, bank-card-like panel with
 * the balance counting up, "Add money" / "Withdraw" (coming soon) and the
 * payment methods that will power them. The balance is demo credit until
 * real top-ups exist, and the card says so.
 */
export function WalletCard({ balance, showLink = true, className, idPrefix = "wallet" }: { balance: number; showLink?: boolean; className?: string; idPrefix?: string }) {
  const t = useTranslations("wallet");
  return (
    <section
      aria-labelledby={`${idPrefix}-title`}
      className={cn(
        "relative overflow-hidden rounded-3xl bg-[linear-gradient(140deg,#161616_0%,#242424_60%,#2E2E2E_100%)] p-5 text-wl-on-inverse shadow-[var(--shadow-lift)]",
        className,
      )}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-20 -right-16 size-56 animate-blob rounded-full bg-wl-lime/25 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(rgb(255_255_255/0.06)_1px,transparent_1px)] [background-size:18px_18px] [mask-image:linear-gradient(to_bottom_left,black,transparent_70%)]" />
      </div>

      <div className="relative flex items-center justify-between gap-2">
        <h2 id={`${idPrefix}-title`} className="flex items-center gap-2 text-sm text-wl-on-inverse-dim">
          <span className="flex size-8 items-center justify-center rounded-xl bg-wl-lime text-wl-on-lime">
            <Wallet aria-hidden className="size-4" />
          </span>
          {t("title")}
        </h2>
        <span className="rounded-full border border-wl-on-inverse/15 px-2.5 py-0.5 text-[11px] text-wl-on-inverse-dim">{t("demo")}</span>
      </div>

      <div className="relative mt-5">
        <p className="text-xs text-wl-on-inverse-dim">{t("balance")}</p>
        <p className="mt-1 font-display text-4xl font-extrabold tracking-tight">
          <span className="mr-1 text-wl-lime">৳</span>
          <CountUp value={balance} decimals={2} />
        </p>
      </div>

      <div className="relative mt-5 grid grid-cols-2 gap-2">
        {[
          { icon: ArrowDownToLine, label: t("addMoney") },
          { icon: ArrowUpFromLine, label: t("withdraw") },
        ].map(({ icon: Icon, label }) => (
          <button
            key={label}
            type="button"
            disabled
            aria-describedby={`${idPrefix}-soon`}
            className="relative flex h-11 cursor-not-allowed items-center justify-center gap-1.5 rounded-full border border-wl-on-inverse/15 bg-wl-on-inverse/5 text-sm font-medium text-wl-on-inverse/80"
          >
            <Icon aria-hidden className="size-4" />
            {label}
            <span className="absolute -top-2 right-2 rounded-full bg-wl-lime px-1.5 text-[10px] font-semibold text-wl-on-lime">{t("soon")}</span>
          </button>
        ))}
      </div>
      <p id={`${idPrefix}-soon`} className="sr-only">
        {t("soonLong")}
      </p>

      <PaymentMethods tone="dark" className="relative mt-5" />

      {showLink ? (
        <Link href="/wallet" className="relative mt-4 inline-flex min-h-11 items-center gap-1 text-sm text-wl-on-inverse-dim hover:text-wl-on-inverse">
          {t("history")}
          <ArrowUpRight aria-hidden className="size-4" />
        </Link>
      ) : null}
    </section>
  );
}
