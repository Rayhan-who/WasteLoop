"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarClock, CheckCircle2, Handshake, ShieldAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelPickupAction, confirmHandoverAction, confirmPickupAction, proposePickupAction } from "@/lib/actions/exchange";
import type { FormErrorCode } from "@/lib/actions/result";
import type { PickupAction, PickupStatus, Side } from "@/lib/exchange/transitions";
import { cn } from "@/lib/utils";

export type PickupView = {
  status: PickupStatus;
  at: string;
  proposedByMe: boolean;
  providerConfirmed: boolean;
  takerConfirmed: boolean;
  completedAt: string | null;
};

/**
 * FR-6.1 pickup scheduling and FR-5.4 mutual handover confirmation.
 * Times are entered as Dhaka time and must fall inside the listing's window.
 */
export function PickupPanel({
  requestId,
  side,
  actions,
  pickup,
  minLocal,
  maxLocal,
  edible,
  forSale,
  paid,
}: {
  requestId: string;
  side: Side;
  actions: PickupAction[];
  pickup: PickupView | null;
  minLocal: string;
  maxLocal: string;
  edible: boolean;
  forSale: boolean;
  paid: boolean;
}) {
  const t = useTranslations("exchange.pickup");
  const tErr = useTranslations("formErrors");
  const format = useFormatter();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(actions.includes("propose"));
  const [when, setWhen] = useState(minLocal);

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: FormErrorCode }>, done: string) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        toast.error(tErr(result.error));
        return;
      }
      toast.success(done);
      setShowForm(false);
      router.refresh();
    });

  const at = pickup ? format.dateTime(new Date(pickup.at), { dateStyle: "full", timeStyle: "short" }) : null;
  const myConfirmed = pickup ? (side === "provider" ? pickup.providerConfirmed : pickup.takerConfirmed) : false;
  const theirConfirmed = pickup ? (side === "provider" ? pickup.takerConfirmed : pickup.providerConfirmed) : false;

  return (
    <section aria-labelledby="pickup-heading" className="space-y-4 wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
      <h2 id="pickup-heading" className="flex items-center gap-2 text-lg font-medium">
        <CalendarClock aria-hidden className="size-5" />
        {t("title")}
      </h2>

      {pickup?.status === "completed" ? (
        <p className="flex items-start gap-2 rounded-xl bg-wl-success-tint p-3 text-wl-success">
          <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0" />
          {t("completed", { at: format.dateTime(new Date(pickup.completedAt ?? pickup.at), { dateStyle: "medium", timeStyle: "short" }) })}
        </p>
      ) : !pickup || pickup.status === "cancelled" ? (
        <p className="text-wl-ink-soft">{pickup?.status === "cancelled" ? t("wasCancelled") : t("none")}</p>
      ) : (
        <div className={cn("space-y-1 rounded-xl p-3", pickup.status === "confirmed" ? "bg-wl-primary-tint" : "bg-wl-pending-tint text-wl-pending-text")}>
          <p className="font-medium">{pickup.status === "confirmed" ? t("agreed", { at: at ?? "" }) : t("proposed", { at: at ?? "" })}</p>
          {pickup.status !== "confirmed" ? <p className="text-sm">{pickup.proposedByMe ? t("waitingForThem") : t("theyProposed")}</p> : null}
        </div>
      )}

      {actions.includes("confirmTime") ? (
        <Button size="lg" className="h-12 rounded-full px-6" disabled={pending} onClick={() => run(() => confirmPickupAction(requestId), t("confirmedToast"))}>
          <CalendarCheck aria-hidden className="size-4" />
          {t("confirmTime")}
        </Button>
      ) : null}

      {showForm ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => proposePickupAction(requestId, when), t("proposedToast"));
          }}
        >
          <label htmlFor="pickup-when" className="text-sm font-medium">
            {t("chooseTime")}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="pickup-when"
              type="datetime-local"
              required
              min={minLocal}
              max={maxLocal}
              value={when}
              onChange={(e) => setWhen(e.target.value)}
              className="h-11 flex-1 rounded-xl border border-wl-border bg-wl-surface px-3 text-base outline-none focus-visible:border-wl-ink"
            />
            <Button type="submit" className="h-11 rounded-full px-5" disabled={pending}>
              {pickup && pickup.status !== "cancelled" ? t("sendNewTime") : t("propose")}
            </Button>
          </div>
          <p className="text-xs text-wl-ink-muted">{t("windowHint")}</p>
        </form>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {actions.includes("reschedule") && !showForm ? (
          <Button variant="outline" className="h-10 rounded-full px-4" onClick={() => setShowForm(true)}>
            {t("reschedule")}
          </Button>
        ) : null}
        {actions.includes("cancelPickup") ? (
          <Button variant="ghost" className="h-10 rounded-full px-4 text-wl-danger" disabled={pending} onClick={() => run(() => cancelPickupAction(requestId, ""), t("cancelledToast"))}>
            {t("cancelTime")}
          </Button>
        ) : null}
      </div>

      {pickup?.status === "confirmed" ? (
        <div className="space-y-3 border-t border-wl-border pt-4">
          <h3 className="flex items-center gap-2 font-medium">
            <Handshake aria-hidden className="size-5" />
            {t("handoverTitle")}
          </h3>
          {edible ? (
            <p role="note" className="flex gap-2 rounded-xl bg-wl-pending-tint p-3 text-sm text-wl-pending-text">
              <ShieldAlert aria-hidden className="size-5 shrink-0" />
              {t("foodSafety")}
            </p>
          ) : null}
          <ul className="space-y-1 text-sm">
            <li>{myConfirmed ? `✓ ${t("youConfirmed")}` : `○ ${t("youNotYet")}`}</li>
            <li>{theirConfirmed ? `✓ ${t("theyConfirmed")}` : `○ ${t("theyNotYet")}`}</li>
          </ul>
          {forSale && !paid ? <p className="text-sm text-wl-money">{t("payFirst")}</p> : null}
          {actions.includes("confirmHandover") ? (
            <Button
              size="lg"
              className="h-12 rounded-full px-6"
              disabled={pending}
              onClick={() => run(() => confirmHandoverAction(requestId), t("handoverToast"))}
            >
              <Handshake aria-hidden className="size-4" />
              {t("confirmHandover")}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
