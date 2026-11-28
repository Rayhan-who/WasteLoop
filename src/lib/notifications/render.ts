import type { Json } from "@/lib/supabase/database.types";

/**
 * Notification text is rendered from `type` + `params` in the reader's
 * language (messages: notificationTypes.<type>.title / .body), so it follows
 * the user's language even after they switch. Older rows without params (and
 * unknown types) fall back to the stored title/body.
 */
export type NotificationRow = { type: string; title: string; body: string; params: Json };

type Translator = {
  has: (key: string) => boolean;
  (key: string, values?: Record<string, string | number>): string;
};

export function renderNotification(
  t: Translator,
  n: NotificationRow,
  formatDate: (iso: string) => string,
  streamLabel: (stream: string) => string,
): { title: string; body: string } {
  const params = (n.params && typeof n.params === "object" && !Array.isArray(n.params) ? n.params : {}) as Record<string, Json>;
  const key = `notificationTypes.${n.type.replace(/\./g, "_")}`;
  if (Object.keys(params).length === 0 || !t.has(`${key}.title`)) {
    return { title: n.title, body: n.body };
  }
  const values: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined) continue;
    if (k === "at" && typeof v === "string") values[k] = formatDate(v);
    else if (k === "stream" && typeof v === "string") values[k] = streamLabel(v);
    else if (typeof v === "number") values[k] = v;
    else values[k] = String(v);
  }
  for (const k of ["listing", "name", "reason", "preview", "at", "stream", "amount", "receipt", "note"]) values[k] ??= "";
  values.rating ??= 0;
  values.kg ??= 0;
  return { title: t(`${key}.title`, values), body: t.has(`${key}.body`) ? t(`${key}.body`, values) : "" };
}
