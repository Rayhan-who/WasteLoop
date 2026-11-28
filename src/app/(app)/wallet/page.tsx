import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Gift, Info, ReceiptText, RotateCcw, type LucideIcon } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { Reveal } from "@/components/motion/reveal";
import { WalletCard } from "@/components/wallet/wallet-card";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("wallet"))("title") };
}

type Kind = "welcome_credit" | "payment_sent" | "payment_received" | "refund_in" | "refund_out" | "adjustment";
const ICONS: Record<Kind, LucideIcon> = {
  welcome_credit: Gift,
  payment_sent: ArrowUpRight,
  payment_received: ArrowDownLeft,
  refund_in: RotateCcw,
  refund_out: RotateCcw,
  adjustment: Info,
};

/** The member's wallet: balance (demo credit), coming-soon methods, and the full ledger. */
export default async function WalletPage() {
  const [t, format, user, supabase] = await Promise.all([getTranslations("wallet"), getFormatter(), getCurrentUser(), createClient()]);
  const [{ data: bal }, { data: entries }] = await Promise.all([
    supabase.rpc("my_wallet_balance"),
    supabase
      .from("wallet_entries")
      .select("id, amount, kind, created_at, transaction:transactions(request_id, receipt_number)")
      .eq("user_id", user?.id ?? "")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  const balance = Number(bal ?? 0);
  const money = (v: number) => format.number(Math.abs(v), { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <>
      <PageBanner eyebrow={t("eyebrow")} title={t("title")} subtitle={t("subtitle")} />
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 md:px-8 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-4 lg:self-start">
          <WalletCard balance={balance} showLink={false} />
          <p className="flex items-start gap-2 wl-card rounded-3xl border border-wl-border bg-wl-surface p-4 text-sm text-wl-ink-soft">
            <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t("demoNote")}
          </p>
        </div>

        <Reveal as="section" className="wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
          <h2 className="mb-4 font-display text-lg font-bold">{t("activity")}</h2>
          {(entries ?? []).length === 0 ? (
            <p className="text-sm text-wl-ink-soft">{t("empty")}</p>
          ) : (
            <ul className="divide-y divide-wl-border">
              {(entries ?? []).map((e) => {
                const kind = e.kind as Kind;
                const Icon = ICONS[kind];
                const amount = Number(e.amount);
                const tx = Array.isArray(e.transaction) ? e.transaction[0] : e.transaction;
                return (
                  <li key={e.id} className="flex items-center gap-3 py-3">
                    <span
                      aria-hidden
                      className={cn("flex size-10 shrink-0 items-center justify-center rounded-full", amount > 0 ? "bg-wl-lime-soft text-wl-lime-text" : "bg-wl-chrome-soft text-wl-ink-soft")}
                    >
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{t(`kinds.${kind}`)}</p>
                      <p className="text-xs text-wl-ink-muted">
                        {format.dateTime(new Date(e.created_at), { dateStyle: "medium", timeStyle: "short" })}
                        {tx?.receipt_number ? ` · ${tx.receipt_number}` : ""}
                      </p>
                    </div>
                    {tx?.request_id && (kind === "payment_sent" || kind === "payment_received") ? (
                      <Link href={`/requests/${tx.request_id}/receipt`} className="hidden items-center gap-1 text-xs text-wl-ink-soft hover:text-wl-ink sm:inline-flex">
                        <ReceiptText aria-hidden className="size-3.5" />
                        {t("receipt")}
                      </Link>
                    ) : null}
                    <span className={cn("font-display font-bold whitespace-nowrap tabular-nums", amount > 0 ? "text-wl-lime-text" : "text-wl-ink")}>
                      {amount > 0 ? "+" : "−"}৳{money(amount)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Reveal>
      </div>
    </>
  );
}
