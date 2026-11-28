"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Receipt, Wallet } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { startPaymentAction } from "@/lib/actions/payments";

/**
 * FR-7.1 payment for a for-sale exchange (burgundy = money, §7.5). Only the
 * taker pays; the provider sees the status. Free and donation exchanges never
 * render this panel (FR-7.3).
 */
export function PaymentPanel({
  requestId,
  side,
  amount,
  currency,
  paid,
  canPay,
}: {
  requestId: string;
  side: "provider" | "taker";
  amount: number;
  currency: string;
  paid: boolean;
  canPay: boolean;
}) {
  const t = useTranslations("exchange.payment");
  const tErr = useTranslations("formErrors");
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const price = format.number(amount, { style: "currency", currency, maximumFractionDigits: 0 });

  const pay = () =>
    startTransition(async () => {
      const result = await startPaymentAction(requestId);
      if (!result.ok) {
        toast.error(tErr(result.error));
        return;
      }
      router.push(result.data.redirectUrl);
    });

  return (
    <section aria-labelledby="payment-heading" className="space-y-3 rounded-2xl border border-wl-money/30 bg-wl-money-tint p-5">
      <h2 id="payment-heading" className="flex items-center gap-2 text-lg font-medium text-wl-money">
        <Wallet aria-hidden className="size-5" />
        {t("title")}
      </h2>
      <p className="text-2xl font-medium text-wl-money">{price}</p>
      {paid ? (
        <>
          <p className="text-sm text-wl-ink">{side === "taker" ? t("paidByYou") : t("paidToYou")}</p>
          <Button asChild variant="outline" className="rounded-full">
            <Link href={`/requests/${requestId}/receipt`}>
              <Receipt aria-hidden className="size-4" />
              {t("receipt")}
            </Link>
          </Button>
        </>
      ) : side === "taker" ? (
        <>
          <p className="text-sm text-wl-ink">{t("payBeforeHandover")}</p>
          {canPay ? (
            <Button variant="money" size="lg" className="h-12 rounded-full px-6" disabled={pending} onClick={pay}>
              {t("pay", { price })}
            </Button>
          ) : null}
        </>
      ) : (
        <p className="text-sm text-wl-ink">{t("waitingForPayment")}</p>
      )}
      <p className="text-xs text-wl-ink-soft">{t("disclaimer")}</p>
    </section>
  );
}
