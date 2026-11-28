"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/lib/actions/notifications";
import { cn } from "@/lib/utils";

export type RenderedNotification = {
  id: string;
  title: string;
  body: string;
  href: string | null;
  unread: boolean;
  when: string;
};

/** The inbox: opening a notification marks it read; "mark all as read" clears the badge. */
export function NotificationList({ items }: { items: RenderedNotification[] }) {
  const t = useTranslations("notifications");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const anyUnread = items.some((i) => i.unread);

  return (
    <div className="space-y-3">
      {anyUnread ? (
        <div className="flex justify-end">
          <Button
            variant="outline"
            className="h-10 rounded-full px-4"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await markAllNotificationsReadAction();
                router.refresh();
              })
            }
          >
            <CheckCheck aria-hidden className="size-4" />
            {t("markAllRead")}
          </Button>
        </div>
      ) : null}
      <ul className="divide-y divide-wl-border overflow-hidden wl-card rounded-3xl border border-wl-border bg-wl-surface">
        {items.map((n) => {
          const content = (
            <div className="flex gap-3 p-4">
              <span aria-hidden className={cn("mt-2 size-2.5 shrink-0 rounded-full", n.unread ? "bg-wl-danger" : "bg-transparent")} />
              <div className="min-w-0 flex-1">
                <p className={cn("text-wl-ink", n.unread && "font-medium")}>
                  {n.unread ? <span className="sr-only">{t("unread")} </span> : null}
                  {n.title}
                </p>
                {n.body ? <p className="text-sm text-wl-ink-soft">{n.body}</p> : null}
                <p className="mt-1 text-xs text-wl-ink-muted">{n.when}</p>
              </div>
            </div>
          );
          return (
            <li key={n.id}>
              {n.href ? (
                <button
                  type="button"
                  className="block w-full text-left hover:bg-wl-chrome-soft"
                  onClick={() =>
                    startTransition(async () => {
                      if (n.unread) await markNotificationReadAction(n.id);
                      router.push(n.href as string);
                    })
                  }
                >
                  {content}
                </button>
              ) : (
                content
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
