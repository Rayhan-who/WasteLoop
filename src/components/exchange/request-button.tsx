"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormError } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createRequestAction } from "@/lib/actions/exchange";
import type { FormErrorCode } from "@/lib/actions/result";

/** FR-5.1 "Request this" on a listing page: an optional message, then on to the exchange workspace. */
export function RequestButton({ listingId, listingTitle }: { listingId: string; listingTitle: string }) {
  const t = useTranslations("exchange.request");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<FormErrorCode | null>(null);
  const [pending, startTransition] = useTransition();

  const send = () => {
    setError(null);
    startTransition(async () => {
      const result = await createRequestAction(listingId, message);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOpen(false);
      router.push(`/requests/${result.data.id}`);
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="lg" className="h-12 w-full rounded-full">
          <Send aria-hidden className="size-4" />
          {t("button")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{t("title", { listing: listingTitle })}</DialogTitle>
          <DialogDescription>{t("body")}</DialogDescription>
        </DialogHeader>
        <FormError code={error} />
        <div className="space-y-1.5">
          <label htmlFor="request-message" className="text-sm font-medium">
            {t("message")} <span className="font-normal text-wl-ink-muted">({tc("optional")})</span>
          </label>
          <textarea
            id="request-message"
            rows={3}
            maxLength={1000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={t("placeholder")}
            className="w-full rounded-xl border border-wl-border bg-wl-surface px-3 py-2 text-base outline-none focus-visible:border-wl-ink"
          />
        </div>
        <DialogFooter>
          <Button onClick={send} disabled={pending} className="rounded-full">
            {pending ? tc("saving") : t("send")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
