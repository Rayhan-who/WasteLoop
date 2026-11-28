"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { CHANNELS, NOTIFICATION_GROUPS, type NotificationGroup } from "@/lib/notifications/types";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { fail, type ActionResult } from "./result";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function markNotificationReadAction(id: string): Promise<void> {
  if (!UUID.test(id)) return;
  const user = await getCurrentUser();
  if (!user) return;
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id).eq("user_id", user.id).is("read_at", null);
  revalidatePath("/notifications");
}

export async function markAllNotificationsReadAction(): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", user.id).is("read_at", null);
  if (error) return fail("generic");
  revalidatePath("/", "layout");
  return { ok: true };
}

const prefsSchema = z.record(z.enum(Object.keys(NOTIFICATION_GROUPS) as [NotificationGroup, ...NotificationGroup[]]), z.array(z.enum(CHANNELS)));

/**
 * FR-9.2 per-channel preferences, chosen per group and stored per type.
 * Turning off "in app" keeps the inbox record but without an unread badge.
 */
export async function saveNotificationPreferencesAction(input: Partial<Record<NotificationGroup, string[]>>): Promise<ActionResult> {
  const parsed = prefsSchema.safeParse(input);
  if (!parsed.success) return fail("validation");
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");

  const rows = Object.entries(parsed.data).flatMap(([group, channels]) =>
    NOTIFICATION_GROUPS[group as NotificationGroup].map((type) => ({
      user_id: user.id,
      notification_type: type,
      channels: [...new Set(channels)],
    })),
  );
  const supabase = await createClient();
  const { error } = await supabase.from("notification_preferences").upsert(rows, { onConflict: "user_id,notification_type" });
  if (error) {
    console.error("saveNotificationPreferencesAction", error);
    return fail("generic");
  }
  revalidatePath("/settings");
  return { ok: true };
}
