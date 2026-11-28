"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { completeMockPaymentAction } from "@/lib/actions/payments";

/** The mock gateway's two outcomes. */
export function MockCheckout({ transactionId, price }: { transactionId: string; price: string }) {
  const t = useTranslations("mockGateway");
  const tErr = useTranslations("formErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const finish = (outcome: "paid" | "failed") =>
    startTransition(async () => {
      const result = await completeMockPaymentAction(transactionId, outcome);
      if (!result.ok) {
        toast.error(tErr(result.error));
        return;
      }
      router.push(`/requests/${result.data.requestId}?payment=${result.data.status}`);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      <Button variant="money" size="lg" className="h-12 flex-1 rounded-full" disabled={pending} onClick={() => finish("paid")}>
        {t("payNow", { price })}
      </Button>
      <Button variant="outline" size="lg" className="h-12 flex-1 rounded-full" disabled={pending} onClick={() => finish("failed")}>
        {t("simulateFailure")}
      </Button>
    </div>
  );
}
