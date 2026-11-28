import type { Metadata } from "next";
import { BellOff } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";
import { PageBanner } from "@/components/app-shell/page-banner";
import { NotificationList, type RenderedNotification } from "@/components/notifications/notification-list";
import { isLinkReady } from "@/lib/nav";
import { renderNotification } from "@/lib/notifications/render";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("notifications") };
}

/** FR-9.1 in-app notifications, newest first, rendered in the reader's language. */
export default async function NotificationsPage() {
  const [t, tAll, tStreams, format, user, supabase] = await Promise.all([
    getTranslations("notifications"),
    getTranslations(),
    getTranslations("streams"),
    getFormatter(),
    getCurrentUser(),
    createClient(),
  ]);
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, body, params, link_url, read_at, created_at")
    .eq("user_id", user?.id ?? "")
    .order("created_at", { ascending: false })
    .limit(100);
  const now = new Date();

  const items: RenderedNotification[] = (data ?? []).map((n) => {
    const { title, body } = renderNotification(
      tAll as unknown as Parameters<typeof renderNotification>[0],
      n,
      (iso) => format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" }),
      (s) => (tStreams.has(s as "edible_food") ? tStreams(s as "edible_food") : s),
    );
    return {
      id: n.id,
      title,
      body,
      href: n.link_url && isLinkReady(n.link_url) ? n.link_url : null,
      unread: !n.read_at,
      when: format.relativeTime(new Date(n.created_at), now),
    };
  });

  return (
    <>
      <PageBanner title={t("title")} />
      <div className="mx-auto max-w-3xl px-4 py-6 md:px-8">
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-wl-grey-200 bg-wl-surface px-6 py-16 text-center">
            <BellOff aria-hidden className="size-10 text-wl-ink-muted" />
            <p className="text-wl-ink-soft">{t("empty")}</p>
          </div>
        ) : (
          <NotificationList items={items} />
        )}
      </div>
    </>
  );
}
