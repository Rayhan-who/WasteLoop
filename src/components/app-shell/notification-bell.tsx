"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";

/**
 * Live unread badge (FR-9.1): listens to the user's notifications through
 * Supabase Realtime (RLS limits the stream to their own rows) and recounts
 * on any change.
 */
export function NotificationBell({ userId, initial }: { userId: string; initial: number }) {
  const t = useTranslations("nav");
  const format = useFormatter();
  const [unread, setUnread] = useState(initial);

  useEffect(() => {
    const supabase = createClient();
    const recount = async () => {
      const { count } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .is("read_at", null);
      if (typeof count === "number") setUnread(count);
    };
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` }, () => void recount())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  return (
    <Link
      href="/notifications"
      className="relative inline-flex size-11 items-center justify-center rounded-full text-wl-ink transition-colors hover:bg-wl-chrome-soft"
      aria-label={t("notificationsCount", { count: unread })}
    >
      <Bell aria-hidden className="size-6" />
      {unread > 0 ? (
        <span
          aria-hidden
          className="absolute top-1 right-1 flex min-w-5 items-center justify-center rounded-full bg-wl-danger px-1 text-[11px] leading-5 font-medium text-wl-on-inverse ring-2 ring-wl-chrome"
        >
          {/* Same digits as the accessible name (Bangla digits in bn). */}
          {unread > 99 ? `${format.number(99)}+` : format.number(unread)}
        </span>
      ) : null}
    </Link>
  );
}
