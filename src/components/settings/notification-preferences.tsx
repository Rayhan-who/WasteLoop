"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { saveNotificationPreferencesAction } from "@/lib/actions/notifications";
import { CHANNELS, NOTIFICATION_GROUPS, type Channel, type NotificationGroup } from "@/lib/notifications/types";

/**
 * FR-9.2 per-channel notification preferences, one row per group with
 * in-app / e-mail / SMS checkboxes. Built as a real table so screen readers
 * announce the row and column for each checkbox.
 */
export function NotificationPreferences({ initial, hasPhone }: { initial: Record<NotificationGroup, Channel[]>; hasPhone: boolean }) {
  const t = useTranslations("settings.notifications");
  const tc = useTranslations("common");
  const [prefs, setPrefs] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();
  const groups = Object.keys(NOTIFICATION_GROUPS) as NotificationGroup[];

  const toggle = (g: NotificationGroup, c: Channel) => {
    setDirty(true);
    setPrefs((p) => ({ ...p, [g]: p[g].includes(c) ? p[g].filter((x) => x !== c) : [...p[g], c] }));
  };

  const save = () =>
    startTransition(async () => {
      const result = await saveNotificationPreferencesAction(prefs);
      if (!result.ok) {
        toast.error(t("saveFailed"));
        return;
      }
      setDirty(false);
      toast.success(t("saved"));
    });

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[22rem] text-sm">
          <caption className="sr-only">{t("caption")}</caption>
          <thead>
            <tr className="border-b border-wl-border text-left">
              <th scope="col" className="py-2 font-medium">
                {t("what")}
              </th>
              {CHANNELS.map((c) => (
                <th key={c} scope="col" className="w-20 py-2 text-center font-medium">
                  {t(`channels.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g} className="border-b border-wl-border last:border-0">
                <th scope="row" className="py-3 pr-2 text-left font-normal">
                  <span className="block font-medium">{t(`groups.${g}.title`)}</span>
                  <span className="block text-xs text-wl-ink-soft">{t(`groups.${g}.hint`)}</span>
                </th>
                {CHANNELS.map((c) => (
                  <td key={c} className="text-center">
                    <input
                      type="checkbox"
                      aria-label={`${t(`groups.${g}.title`)}: ${t(`channels.${c}`)}`}
                      checked={prefs[g].includes(c)}
                      disabled={c === "sms" && !hasPhone}
                      onChange={() => toggle(g, c)}
                      className="size-5 accent-wl-ink"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!hasPhone ? <p className="text-xs text-wl-ink-muted">{t("smsNeedsPhone")}</p> : null}
      <p className="text-xs text-wl-ink-muted">{t("deliveryNote")}</p>
      <Button variant="outline" className="rounded-full" disabled={!dirty || pending} onClick={save}>
        {pending ? tc("saving") : t("save")}
      </Button>
    </div>
  );
}
