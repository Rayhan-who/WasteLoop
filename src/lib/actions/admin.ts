"use server";

import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/auth";
import { createNotification } from "@/lib/notifications";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { fail, type ActionResult } from "./result";

/**
 * Admin moderation (FR-11.1–11.3). Every action re-checks is_admin() on the
 * server (never trusting the UI), runs as the admin user so RLS admin
 * policies apply, and appends to admin_audit_log. The service-role client is
 * used only where the database offers no user-level path (deleting an auth
 * account, cancelling someone else's exchange) — admin-only code paths, as
 * the Build Prompt allows.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (s: string | undefined, max = 1000) => (s ?? "").trim().slice(0, max);

async function requireAdminContext() {
  const user = await getCurrentUser();
  if (!user || !(await isAdmin())) return null;
  return { user, supabase: await createClient() };
}

async function audit(
  supabase: Awaited<ReturnType<typeof createClient>>,
  actorId: string,
  action: string,
  targetType: string,
  targetId: string | null,
  detail: Record<string, Json> = {},
) {
  const { error } = await supabase.from("admin_audit_log").insert({ actor_id: actorId, action, target_type: targetType, target_id: targetId, detail });
  if (error) console.error("audit", action, error.message);
}

/** FR-2.2 / FR-11.1 approve, reject or ask for more information on an organisation. */
export async function reviewVerificationAction(orgId: string, decision: "approved" | "rejected" | "more_info", note: string): Promise<ActionResult> {
  if (!UUID.test(orgId)) return fail("notFound");
  const ctx = await requireAdminContext();
  if (!ctx) return fail("notAllowed");
  const reviewerNote = clean(note);
  if (decision !== "approved" && !reviewerNote) return fail("validation");

  const { data: org, error } = await ctx.supabase
    .from("organisations")
    .update({ verification_status: decision, reviewed_by: ctx.user.id, reviewed_at: new Date().toISOString(), reviewer_note: reviewerNote || null })
    .eq("id", orgId)
    .select("owner_id, legal_name")
    .single();
  if (error || !org) return fail("generic");

  await audit(ctx.supabase, ctx.user.id, `organisation.${decision === "approved" ? "approve" : decision === "rejected" ? "reject" : "request_more_info"}`, "organisation", orgId, {
    legal_name: org.legal_name,
    note: reviewerNote,
  });
  await createNotification({
    userId: org.owner_id,
    type: `verification.${decision}`,
    params: { name: org.legal_name, note: reviewerNote },
    link: "/settings#settings-verification",
    actorId: ctx.user.id,
  });
  revalidatePath("/admin/verifications");
  return { ok: true };
}

/** FR-11.1 remove a listing. An exchange in progress on it is cancelled and both sides are told. */
export async function removeListingAction(listingId: string, reason: string): Promise<ActionResult> {
  if (!UUID.test(listingId)) return fail("notFound");
  const ctx = await requireAdminContext();
  if (!ctx) return fail("notAllowed");
  const why = clean(reason, 500);
  if (!why) return fail("validation");

  const { data: listing } = await ctx.supabase.from("listings").select("id, title, provider_id, status").eq("id", listingId).maybeSingle();
  if (!listing) return fail("notFound");
  if (listing.status === "removed") return { ok: true };

  if (listing.status === "reserved") {
    const admin = createAdminClient();
    const { data: active } = await admin.from("requests").select("id, taker_id").eq("listing_id", listingId).eq("status", "accepted");
    for (const r of active ?? []) {
      await admin.from("requests").update({ status: "cancelled", decided_at: new Date().toISOString() }).eq("id", r.id);
      await admin.from("pickups").update({ status: "cancelled", cancelled_reason: why }).eq("request_id", r.id).neq("status", "completed");
      await createNotification({ userId: r.taker_id, type: "exchange.cancelled", params: { listing: listing.title, name: "WasteLoop", reason: why }, link: `/requests/${r.id}` });
    }
  }

  const { error } = await ctx.supabase.from("listings").update({ status: "removed", flagged_for_review: false }).eq("id", listingId);
  if (error) return fail("generic");
  await audit(ctx.supabase, ctx.user.id, "listing.remove", "listing", listingId, { title: listing.title, reason: why });
  await createNotification({ userId: listing.provider_id, type: "listing.removed", params: { listing: listing.title, reason: why }, link: "/my-listings?tab=ended" });
  revalidatePath("/admin/listings");
  revalidatePath("/marketplace");
  return { ok: true };
}

/** FR-11.2 suspend or reinstate a user. Suspended users are signed out and hidden from the marketplace. */
export async function setSuspendedAction(userId: string, suspended: boolean, reason: string): Promise<ActionResult> {
  if (!UUID.test(userId)) return fail("notFound");
  const ctx = await requireAdminContext();
  if (!ctx) return fail("notAllowed");
  if (userId === ctx.user.id) return fail("notAllowed");
  const why = clean(reason, 500);
  if (suspended && !why) return fail("validation");

  const { error } = await ctx.supabase.from("profiles").update({ is_suspended: suspended }).eq("id", userId);
  if (error) return fail("generic");
  await audit(ctx.supabase, ctx.user.id, suspended ? "user.suspend" : "user.unsuspend", "user", userId, { reason: why });
  if (suspended) await createNotification({ userId, type: "account.suspended", params: { reason: why } });
  revalidatePath("/admin/users");
  return { ok: true };
}

/** FR-11.1 close a report as actioned or dismissed. */
export async function handleReportAction(reportId: string, outcome: "actioned" | "dismissed", note: string): Promise<ActionResult> {
  if (!UUID.test(reportId)) return fail("notFound");
  const ctx = await requireAdminContext();
  if (!ctx) return fail("notAllowed");
  const { data, error } = await ctx.supabase
    .from("reports")
    .update({ status: outcome, handled_by: ctx.user.id, handled_at: new Date().toISOString() })
    .eq("id", reportId)
    .eq("status", "open")
    .select("target_type, target_id, reason, reporter_id, listing_ref")
    .maybeSingle();
  if (error) return fail("generic");
  if (!data) return { ok: true };
  // Tell the reporter their report was looked at (never what happened to the other person).
  await createNotification({
    userId: data.reporter_id,
    type: outcome === "actioned" ? "report.actioned" : "report.dismissed",
    params: { listing: data.listing_ref ?? "", note: clean(note, 300) ?? "" },
    link: "/reports",
  });
  await audit(ctx.supabase, ctx.user.id, outcome === "actioned" ? "report.action" : "report.dismiss", "report", reportId, {
    target_type: data.target_type,
    target_id: data.target_id,
    reason: data.reason,
    note: clean(note, 500),
  });
  revalidatePath("/admin/reports");
  revalidatePath("/reports");
  return { ok: true };
}

/**
 * Erase one account. Deleting the auth user cascades through the profile; if
 * completed exchanges reference it (payments, reviews), the profile is
 * anonymised and the login disabled instead, which keeps the other party's
 * history intact.
 */
async function eraseAccount(userId: string): Promise<"deleted" | "anonymised"> {
  const admin = createAdminClient();
  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (!deleteError) return "deleted";
  await admin
    .from("profiles")
    .update({
      display_name: "Deleted user",
      org_name: null,
      phone: null,
      bio: null,
      avatar_url: null,
      general_location: null,
      approx_point: null,
      deactivated_at: new Date().toISOString(),
    })
    .eq("id", userId);
  await admin.from("saved_interests").delete().eq("user_id", userId);
  await admin.from("notifications").delete().eq("user_id", userId);
  await admin.from("listings").update({ status: "removed" }).eq("provider_id", userId).in("status", ["draft", "available", "paused", "expired"]);
  await admin.auth.admin.updateUserById(userId, { email: `deleted-${userId}@deleted.invalid`, ban_duration: "876000h", user_metadata: {} });
  return "anonymised";
}

/** Data removal (FR-1.x): the member asked for their data to be erased. The request row is kept as the record of compliance. */
export async function completeRemovalRequestAction(requestId: string): Promise<ActionResult> {
  if (!UUID.test(requestId)) return fail("notFound");
  const ctx = await requireAdminContext();
  if (!ctx) return fail("notAllowed");
  const { data: req } = await ctx.supabase.from("data_removal_requests").select("id, user_id, status").eq("id", requestId).maybeSingle();
  if (!req || req.status !== "open") return fail("notFound");

  const method = req.user_id ? await eraseAccount(req.user_id) : "already_gone";
  await ctx.supabase.from("data_removal_requests").update({ status: "completed", handled_by: ctx.user.id, handled_at: new Date().toISOString() }).eq("id", requestId);
  await audit(ctx.supabase, ctx.user.id, "user.erase", "user", req.user_id, { method });
  revalidatePath("/admin/users");
  return { ok: true };
}

/**
 * FR-11.2 remove any account (spam, fraud, abuse), with a reason. Refused for
 * the admin's own account and for other admins (remove their admin role in
 * the database first). Uses the same erase path as a data-removal request.
 */
export async function deleteUserAction(userId: string, reason: string): Promise<ActionResult> {
  if (!UUID.test(userId)) return fail("notFound");
  const ctx = await requireAdminContext();
  if (!ctx) return fail("notAllowed");
  if (userId === ctx.user.id) return fail("notAllowed");
  const why = clean(reason, 500);
  if (!why) return fail("validation");

  const [{ data: target }, { data: targetRoles }] = await Promise.all([
    ctx.supabase.from("profiles").select("id, display_name, org_name, email").eq("id", userId).maybeSingle(),
    ctx.supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);
  if (!target) return fail("notFound");
  if ((targetRoles ?? []).some((r) => r.role === "admin")) return fail("notAllowed");

  // Write the audit entry first: if the account row disappears, the record still names it.
  await audit(ctx.supabase, ctx.user.id, "user.delete", "user", userId, {
    reason: why,
    name: target.org_name ?? target.display_name,
    email: target.email,
  });
  const method = await eraseAccount(userId);
  await audit(ctx.supabase, ctx.user.id, "user.delete.done", "user", userId, { method });
  // Close any open data-removal request for the same account.
  await ctx.supabase
    .from("data_removal_requests")
    .update({ status: "completed", handled_by: ctx.user.id, handled_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("status", "open");
  revalidatePath("/admin");
  revalidatePath("/admin/users");
  return { ok: true };
}
