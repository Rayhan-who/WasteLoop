"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { loadExchange } from "@/lib/exchange/load";
import { isCompleted } from "@/lib/exchange/transitions";
import { REPORT_REASONS } from "@/lib/report-reasons";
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
  detail: z.string().trim().max(1000).optional(),
});

/**
 * FR-8.3 report a listing or a user. Moderators review reports in the admin
 * queue. This is also the Phase 1 fallback for FR-11.5 content screening.
 */
export async function reportAction(input: z.input<typeof reportSchema>): Promise<ActionResult> {
  const parsed = reportSchema.safeParse(input);
  if (!parsed.success) return fail("validation");
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");
  if (parsed.data.targetType === "user" && parsed.data.targetId === user.id) return fail("notAllowed");

  const supabase = await createClient();
  const { error } = await supabase.from("reports").insert({
    reporter_id: user.id,
    target_type: parsed.data.targetType,
    target_id: parsed.data.targetId,
    reason: parsed.data.reason,
    detail: parsed.data.detail || null,
  });
  // 23505: this user already has an open report on this target — treat as success.
  if (error && error.code !== "23505") {
    console.error("reportAction", error);
    return fail("generic");
  }
  return { ok: true };
}
