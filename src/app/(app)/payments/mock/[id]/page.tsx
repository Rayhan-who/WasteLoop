import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FlaskConical, Wallet } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { MockCheckout } from "@/components/exchange/mock-checkout";
import { getCurrentUser } from "@/lib/supabase/server";
import { createClient } from "@/lib/supabase/server";

type Params = { id: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mockGateway"))("title") };
}

/**
 * The mock payment gateway (PAYMENT_PROVIDER=mock). Stands in for SSLCommerz
 * or bKash's hosted checkout page: the payer chooses success or failure, and
 * the outcome comes back as a signed callback. No money moves.
 */
export default async function MockGatewayPage({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const [t, format, user, supabase] = await Promise.all([getTranslations("mockGateway"), getFormatter(), getCurrentUser(), createClient()]);
  const { data: tx } = await supabase.from("transactions").select("id, request_id, amount, currency, status, payer_id").eq("id", id).maybeSingle();
  if (!tx || !user || tx.payer_id !== user.id || tx.status !== "pending") notFound();
  const [{ data: rows }, { data: bal }] = await Promise.all([supabase.rpc("my_requests", { p_request: tx.request_id }), supabase.rpc("my_wallet_balance")]);
  const balance = Number(bal ?? 0);
  const fmt = (v: number) => format.number(v, { style: "currency", currency: tx.currency });
  const ex = rows?.[0];
  const price = format.number(Number(tx.amount), { style: "currency", currency: tx.currency });

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <div className="space-y-6 rounded-3xl border border-wl-border bg-wl-surface p-6 sm:p-8">
        <p className="flex items-start gap-2 rounded-xl bg-wl-pending-tint p-3 text-sm text-wl-pending-text">
          <FlaskConical aria-hidden className="mt-0.5 size-4 shrink-0" />
          {t("notice")}
        </p>
        <div className="space-y-1 text-center">
          <h1 className="text-sm tracking-wide text-wl-ink-muted uppercase">{t("title")}</h1>
          <p className="text-4xl font-medium text-wl-money">{price}</p>
          <p className="text-wl-ink-soft">{t("for", { listing: ex?.listing_title ?? "", name: ex?.counterpart_name ?? "" })}</p>
        </div>
        <p className="flex items-center gap-3 rounded-2xl border border-wl-border p-3 text-sm">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-wl-lime text-wl-on-lime">
            <Wallet className="size-4" />
          </span>
          <span>
            {t("fromWallet", { balance: fmt(balance) })}
            <span className="block text-xs text-wl-ink-soft">{t("afterPayment", { after: fmt(balance - Number(tx.amount)) })}</span>
          </span>
        </p>
        <MockCheckout transactionId={tx.id} price={price} />
      </div>
    </div>
  );
}
