"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Undo2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  acceptRequestAction,
  cancelExchangeAction,
  declineRequestAction,
  withdrawRequestAction,
} from "@/lib/actions/exchange";
import type { ActionResult } from "@/lib/actions/result";
import type { RequestAction } from "@/lib/exchange/transitions";

/** Accept / decline (provider), withdraw (taker), cancel (either side, with a reason). */
export function ExchangeActions({ requestId, actions }: { requestId: string; actions: RequestAction[] }) {
  const t = useTranslations("exchange.actions");
  const tErr = useTranslations("formErrors");
  const tc = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");

  if (actions.length === 0) return null;

  const run = (fn: () => Promise<ActionResult>, done: string) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        toast.error(tErr(result.error));
        return;
      }
      toast.success(done);
      setCancelOpen(false);
      router.refresh();
    });

  return (
    <div className="flex flex-wrap gap-2">
      {actions.includes("accept") ? (
        <Button size="lg" className="h-12 rounded-full px-6" disabled={pending} onClick={() => run(() => acceptRequestAction(requestId), t("accepted"))}>
          <Check aria-hidden className="size-4" />
          {t("accept")}
        </Button>
      ) : null}
      {actions.includes("decline") ? (
        <Button variant="outline" size="lg" className="h-12 rounded-full px-6" disabled={pending} onClick={() => run(() => declineRequestAction(requestId), t("declined"))}>
          <X aria-hidden className="size-4" />
          {t("decline")}
        </Button>
      ) : null}
      {actions.includes("withdraw") ? (
        <Button variant="outline" size="lg" className="h-12 rounded-full px-6" disabled={pending} onClick={() => run(() => withdrawRequestAction(requestId), t("withdrawn"))}>
          <Undo2 aria-hidden className="size-4" />
          {t("withdraw")}
        </Button>
      ) : null}
      {actions.includes("cancel") ? (
        <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <DialogTrigger asChild>
            <Button variant="ghost" className="h-11 rounded-full px-4 text-wl-danger" disabled={pending}>
              {t("cancel")}
            </Button>
          </DialogTrigger>
          <DialogContent closeLabel={tc("close")}>
            <DialogHeader>
              <DialogTitle>{t("cancelTitle")}</DialogTitle>
              <DialogDescription>{t("cancelBody")}</DialogDescription>
            </DialogHeader>
            <label htmlFor="cancel-reason" className="text-sm font-medium">
              {t("reason")} <span className="font-normal text-wl-ink-muted">({tc("optional")})</span>
            </label>
            <textarea
              id="cancel-reason"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-xl border border-wl-border bg-wl-surface px-3 py-2 text-base outline-none focus-visible:border-wl-ink"
            />
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setCancelOpen(false)}>
                {tc("cancel")}
              </Button>
              <Button
                className="bg-wl-danger text-wl-on-inverse hover:bg-wl-danger/90"
                disabled={pending}
                onClick={() => run(() => cancelExchangeAction(requestId, reason), t("cancelled"))}
              >
                {t("cancelConfirm")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
