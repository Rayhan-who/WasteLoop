import { NextResponse, type NextRequest } from "next/server";
import { isAuthorizedCron } from "@/lib/cron";
import { dispatchPendingNotifications } from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/admin";

/** FR-3.5 hourly: flip listings whose availability window has passed to "expired". */
export async function GET(request: NextRequest) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ ok: false }, { status: 401 });
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("expire_listings");
  if (error) {
    console.error("cron expire-listings", error.message);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  const dispatch = await dispatchPendingNotifications().catch(() => ({ sent: 0, closed: 0 }));
  return NextResponse.json({ ok: true, expired: data, dispatch });
}
