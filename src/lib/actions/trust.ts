"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { loadExchange } from "@/lib/exchange/load";
import { isCompleted } from "@/lib/exchange/transitions";
import { listingPhotoUrl } from "@/lib/listings/queries";
import { normalizeListingRef } from "@/lib/listing-ref";
import { MAX_REPORT_DETAIL, MAX_REPORT_SCREENSHOTS, MIN_REPORT_DETAIL, REPORT_REASONS } from "@/lib/report-reasons";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { fail, type ActionResult } from "./result";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional(),
});

/**
 * FR-8.1 rate the other party once the handover is complete. One review per
 * side per exchange (unique constraint); the database also checks completion
 * and that the reviewee is the other party (reviews_validate).
 */
export async function submitReviewAction(requestId: string, input: { rating: number; comment?: string }): Promise<ActionResult> {
  if (!UUID.test(requestId)) return fail("notFound");
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return fail("validation");
  const ex = await loadExchange(requestId);
  if (!ex) return fail("notFound");
  if (!isCompleted(ex.state)) return fail("notAllowed");

  const supabase = await createClient();
  const { error } = await supabase.from("reviews").insert({
    request_id: requestId,
    reviewer_id: ex.userId,
    reviewee_id: ex.row.counterpart_id as string,
    rating: parsed.data.rating,
    comment: parsed.data.comment || null,
  });
  if (error) {
    if (error.code === "23505") return fail("alreadyCompleted");
    console.error("submitReviewAction", error);
    return fail("generic");
  }
  revalidatePath(`/requests/${requestId}`);
  revalidatePath(`/users/${ex.row.counterpart_id}`);
  return { ok: true };
}

const reportSchema = z.object({
  targetType: z.enum(["listing", "user"]),
  targetId: z.string().regex(UUID),
  reason: z.enum(REPORT_REASONS),
  detail: z.string().trim().min(MIN_REPORT_DETAIL).max(MAX_REPORT_DETAIL),
  evidencePaths: z
    .array(z.string().max(200).regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg|png)$/i))
    .max(MAX_REPORT_SCREENSHOTS)
    .default([]),
});

/**
 * FR-8.3 report a listing or a user, with a description and up to three
 * screenshots (uploaded by the browser to the private report-evidence bucket
 * under the reporter's own folder). Moderators review reports in the admin
 * queue. This is also the Phase 1 fallback for FR-11.5 content screening.
 */
export async function reportAction(input: z.input<typeof reportSchema>): Promise<ActionResult> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return fail("validation");
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");
  const { targetType, targetId, reason, detail, evidencePaths } = parsed.data;
  if (targetType === "user" && targetId === user.id) return fail("notAllowed");
  if (evidencePaths.some((p) => !p.startsWith(`${user.id}/`))) return fail("validation");

  const supabase = await createClient();
  if (targetType === "listing") {
    // Only listings the reporter can see (public, their own exchange, …), and never their own.
    const { data: found } = await supabase.rpc("lookup_listing_ref", { p_listing_id: targetId });
    if (!found?.[0]) return fail("notFound");
    if (found[0].provider_id === user.id) return fail("ownListing");
  }

  const { error } = await supabase.from("reports").insert({
    reporter_id: user.id,
    target_type: targetType,
    target_id: targetId,
    reason,
    detail,
    evidence_paths: evidencePaths,
  });
  if (error) {
    // 23505: this user already has an open report on this target.
    if (error.code === "23505") return fail("alreadyReported");
    console.error("reportAction", error);
    return fail("generic");
  }
  revalidatePath("/reports");
  revalidatePath("/admin/reports");
  revalidatePath("/admin");
  return { ok: true };
}

export type ListingLookup = {
  id: string;
  refCode: string;
  title: string;
  wasteType: string;
  status: string;
  providerName: string;
  isOwn: boolean;
  coverUrl: string | null;
};

/** Find a listing by its ID ("WL-7K3P9X") for the report form. */
export async function lookupListingAction(ref: string): Promise<{ ok: true; listing: ListingLookup } | { ok: false; error: "invalid" | "notFound" }> {
  const code = normalizeListingRef(ref);
  if (!code) return { ok: false, error: "invalid" };
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "notFound" };
  const supabase = await createClient();
  const { data } = await supabase.rpc("lookup_listing_ref", { p_ref: code });
  const row = data?.[0];
  if (!row) return { ok: false, error: "notFound" };
  return {
    ok: true,
    listing: {
      id: row.id,
      refCode: row.ref_code,
      title: row.title,
      wasteType: row.waste_type,
      status: row.status,
      providerName: row.provider_name,
      isOwn: row.provider_id === user.id,
      coverUrl: await listingPhotoUrl(row.cover_photo_path),
    },
  };
}
