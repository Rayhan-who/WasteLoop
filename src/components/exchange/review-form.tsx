"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { submitReviewAction } from "@/lib/actions/trust";
import { cn } from "@/lib/utils";

/** FR-8.1 rate the other party after a completed handover: 1–5 stars and an optional comment. */
export function ReviewForm({ requestId, otherName }: { requestId: string; otherName: string }) {
  const t = useTranslations("exchange.review");
  const tErr = useTranslations("formErrors");
  const tc = useTranslations("common");
  const router = useRouter();
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = () =>
    startTransition(async () => {
      const result = await submitReviewAction(requestId, { rating, comment });
      if (!result.ok) {
        toast.error(tErr(result.error));
        return;
      }
      toast.success(t("thanks"));
      router.refresh();
    });

  return (
    <section aria-labelledby="review-heading" className="space-y-3 wl-card rounded-3xl border border-wl-border bg-wl-surface p-5">
      <h2 id="review-heading" className="text-lg font-medium">
        {t("title", { name: otherName })}
      </h2>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">{t("rating")}</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded-md p-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-wl-ink">
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="sr-only" />
              <span className="sr-only">{t("stars", { count: n })}</span>
              <Star aria-hidden className={cn("size-8", n <= rating ? "fill-current text-wl-pending" : "text-wl-grey-300")} />
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="review-comment" className="block text-sm font-medium">
        {t("comment")} <span className="font-normal text-wl-ink-muted">({tc("optional")})</span>
      </label>
      <textarea
        id="review-comment"
        rows={3}
        maxLength={1000}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        className="w-full rounded-xl border border-wl-border bg-wl-surface px-3 py-2 text-base outline-none focus-visible:border-wl-ink"
      />
      <Button className="rounded-full" disabled={rating === 0 || pending} onClick={submit}>
        {pending ? tc("saving") : t("submit")}
      </Button>
    </section>
  );
}
