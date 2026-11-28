import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron";
import { dispatchPendingNotifications } from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * FR-6.2 hourly: remind both sides 24 h and 2 h before an agreed pickup,
 * then send any e-mail / SMS copies users opted into.
 */
export async function GET(request: NextRequest) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("send_pickup_reminders");
  if (error) {
    console.error("cron pickup-reminders", error.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  const dispatch = await dispatchPendingNotifications().catch(() => ({ sent: 0, closed: 0 }));
  return NextResponse.json({ ok: true, reminders: data, dispatch });
}
