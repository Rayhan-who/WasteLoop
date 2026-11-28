"use client";

import { useState, useTransition } from "react";
import { Flag } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { reportAction } from "@/lib/actions/trust";
import { REPORT_REASONS, type ReportReason } from "@/lib/report-reasons";

/** FR-8.3 report a listing or a user to the moderators. */
export function ReportButton({ targetType, targetId }: { targetType: "listing" | "user"; targetId: string }) {
  const t = useTranslations("report");
  const tErr = useTranslations("formErrors");
  const tc = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState("");
  const [pending, startTransition] = useTransition();

  const submit = () => {
    if (!reason) return;
    startTransition(async () => {
      const result = await reportAction({ targetType, targetId, reason, detail });
      if (!result.ok) {
        toast.error(tErr(result.error));
        return;
      }
      setOpen(false);
      setReason(null);
      setDetail("");
      toast.success(t("thanks"));
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="h-10 rounded-full px-3 text-wl-ink-soft">
          <Flag aria-hidden className="size-4" />
          {targetType === "listing" ? t("reportListing") : t("reportUser")}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={tc("close")}>
        <DialogHeader>
          <DialogTitle>{targetType === "listing" ? t("reportListing") : t("reportUser")}</DialogTitle>
          <DialogDescription>{t("body")}</DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm font-medium">{t("reason")}</legend>
          {REPORT_REASONS.map((r) => (
            <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-wl-chrome-soft">
              <input type="radio" name="report-reason" checked={reason === r} onChange={() => setReason(r)} className="size-5 accent-wl-ink" />
              {t(`reasons.${r}`)}
            </label>
          ))}
        </fieldset>
        <label htmlFor="report-detail" className="text-sm font-medium">
          {t("detail")} <span className="font-normal text-wl-ink-muted">({tc("optional")})</span>
        </label>
        <textarea
          id="report-detail"
          rows={3}
          maxLength={1000}
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
          className="w-full rounded-xl border border-wl-border bg-wl-surface px-3 py-2 text-base outline-none focus-visible:border-wl-ink"
        />
        <DialogFooter>
          <Button onClick={submit} disabled={!reason || pending} className="rounded-full">
            {pending ? tc("saving") : t("submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
