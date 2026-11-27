"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteInterestAction, setInterestActiveAction } from "@/lib/actions/interests";

/** Pause / resume alerts and delete for one saved interest. */
export function InterestActions({ id, active }: { id: string; active: boolean }) {
  const t = useTranslations("interests");
  const tErr = useTranslations("formErrors");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        toast.error(tErr((result.error ?? "generic") as "generic"));
        return;
      }
      toast.success(done);
      router.refresh();
    });

  return (
    <div className="flex flex-wrap gap-2">
      <Button
        variant="outline"
        size="sm"
        className="h-10 rounded-full px-4"
        disabled={pending}
        onClick={() => run(() => setInterestActiveAction(id, !active), active ? t("pausedToast") : t("resumedToast"))}
      >
        {active ? <BellOff aria-hidden className="size-4" /> : <Bell aria-hidden className="size-4" />}
        {active ? t("pause") : t("resume")}
      </Button>
      <Button variant="ghost" size="sm" className="h-10 rounded-full px-4 text-wl-danger" disabled={pending} onClick={() => run(() => deleteInterestAction(id), t("deletedToast"))}>
        <Trash2 aria-hidden className="size-4" />
        {t("delete")}
      </Button>
    </div>
  );
}
