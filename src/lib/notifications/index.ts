import "server-only";
import { createTranslator } from "next-intl";
import { INTL_LOCALE, resolveLocale, type Locale } from "@/i18n/config";
import { publicEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import bn from "@/messages/bn.json";
import en from "@/messages/en.json";
import { getDispatcher } from "./dispatchers";
import { renderNotification } from "./render";

/**
 * Notifications (FR-9.1, FR-9.2).
 *
 * Events inside an exchange create their notification in the same database
 * transaction (migration 013). createNotification() is for trusted server
 * contexts that are not part of an exchange — admin decisions and cron jobs —
 * and therefore uses the service-role client (allowed there, Build Prompt §1).
 * Both paths end in the same table; dispatchPendingNotifications() then sends
 * the e-mail / SMS copies each recipient opted into, in their own language.
 */

const MESSAGES = { en, bn } as const;

export async function createNotification(input: {
  userId: string;
  type: string;
  params?: Record<string, Json>;
  link?: string;
  actorId?: string;
}): Promise<string | null> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("create_notification", {
    p_user: input.userId,
    p_type: input.type,
    p_params: input.params ?? {},
    // Generated types mark these non-null; the SQL accepts NULL for both.
    p_link: (input.link ?? null) as string,
    p_actor: input.actorId,
  });
  if (error) {
    console.error("createNotification", error.message);
    return null;
  }
  // Best effort: send the e-mail/SMS copy straight away.
  await dispatchPendingNotifications(20).catch((e) => console.error("dispatch", e));
  return data;
}

function renderFor(locale: Locale, n: { type: string; params: Json }) {
  const t = createTranslator({ locale, messages: MESSAGES[locale] });
  const tStreams = createTranslator({ locale, messages: MESSAGES[locale], namespace: "streams" });
  const dateFormat = new Intl.DateTimeFormat(INTL_LOCALE[locale], { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
  return renderNotification(
    t as unknown as Parameters<typeof renderNotification>[0],
    { type: n.type, title: n.type, body: "", params: n.params },
    (iso) => dateFormat.format(new Date(iso)),
    (s) => (tStreams.has(s as "edible_food") ? tStreams(s as "edible_food") : s),
  );
}

/**
 * Send e-mail / SMS copies of undelivered notifications according to each
 * recipient's preferences, then mark them dispatched. Failures on optional
 * channels are logged and never block anything (§4.3).
 */
export async function dispatchPendingNotifications(limit = 100): Promise<{ sent: number; closed: number }> {
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("pending_notification_dispatch", { p_limit: limit });
  if (error || !data) {
    if (error) console.error("pending_notification_dispatch", error.message);
    return { sent: 0, closed: 0 };
  }

  const dispatcher = getDispatcher();
  let sent = 0;
  const done: string[] = [];
  for (const n of data) {
    if (!n.id) continue;
    const locale = resolveLocale(n.locale);
    const { title, body } = renderFor(locale, { type: n.type ?? "", params: n.params ?? {} });
    const link = n.link_url ? `${publicEnv.siteUrl}${n.link_url}` : publicEnv.siteUrl;
    const channels = Array.isArray(n.channels) ? (n.channels as string[]) : [];
    try {
      if (channels.includes("email") && n.email) {
        if (await dispatcher.sendEmail({ to: n.email, subject: title, text: `${body}\n\n${link}` })) sent++;
      }
      if (channels.includes("sms") && n.phone) {
        if (await dispatcher.sendSms({ to: n.phone, text: `${title} ${link}` })) sent++;
      }
    } catch (e) {
      console.error("dispatch failed", n.id, e);
    }
    done.push(n.id);
  }
  if (done.length > 0) await admin.rpc("mark_notifications_dispatched", { p_ids: done });
  return { sent, closed: done.length };
}
