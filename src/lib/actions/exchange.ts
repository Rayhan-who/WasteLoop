"use server";

import { revalidatePath } from "next/cache";
import { localInputToIso } from "@/lib/datetime";
import { loadExchange } from "@/lib/exchange/load";
import {
  InvalidTransitionError,
  assertPickupAction,
  assertPickupTime,
  assertRequestAction,
  type PickupAction,
  type RequestAction,
} from "@/lib/exchange/transitions";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { mapDbError } from "./db-errors";
import { fail, type ActionResult } from "./result";

/**
 * One Server Action per exchange transition (Build Prompt §4). Each checks
 * the guard in src/lib/exchange/transitions.ts first (clear errors, unit
 * tested), then calls the database function, which re-checks everything
 * and applies the change atomically.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function revalidateExchange(requestId?: string) {
  revalidatePath("/requests");
  if (requestId) revalidatePath(`/requests/${requestId}`);
  revalidatePath("/my-listings");
  revalidatePath("/marketplace");
  revalidatePath("/dashboard");
}

function guardFailure(e: unknown): ActionResult | null {
  if (e instanceof InvalidTransitionError) {
    if (e.reason === "window_passed") return fail(e.machine === "pickup" ? "timePast" : "windowPassed");
    if (e.reason === "window_invalid") return fail("outsideWindow");
    return fail("notAllowed");
  }
  return null;
}

async function runRequestTransition(requestId: string, action: RequestAction, rpc: () => PromiseLike<{ error: unknown }>) {
  if (!UUID.test(requestId)) return fail("notFound");
  const ex = await loadExchange(requestId);
  if (!ex) return fail("notFound");
  try {
    assertRequestAction(action, ex.state);
  } catch (e) {
    return guardFailure(e) ?? fail("generic");
  }
  const { error } = await rpc();
  if (error) return fail(mapDbError(error as { message?: string }));
  revalidateExchange(requestId);
  return { ok: true } as const;
}

async function runPickupTransition(requestId: string, action: PickupAction, rpc: () => PromiseLike<{ error: unknown; data?: unknown }>) {
  if (!UUID.test(requestId)) return { result: fail("notFound") };
  const ex = await loadExchange(requestId);
  if (!ex) return { result: fail("notFound") };
  try {
    assertPickupAction(action, ex.state);
  } catch (e) {
    return { result: guardFailure(e) ?? fail("generic") };
  }
  const { error, data } = await rpc();
  if (error) return { result: fail(mapDbError(error as { message?: string })) };
  revalidateExchange(requestId);
  return { result: { ok: true } as const, data };
}

/** FR-5.1 request a listing. Returns the new request id. */
export async function createRequestAction(listingId: string, message: string): Promise<ActionResult<{ id: string }>> {
  if (!UUID.test(listingId)) return fail("notFound");
  if (!(await getCurrentUser())) return fail("sessionExpired");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("exchange_create_request", { p_listing: listingId, p_message: message.slice(0, 1000) });
  if (error || !data) return fail(mapDbError(error));
  revalidateExchange(data);
  revalidatePath(`/listings/${listingId}`);
  return { ok: true, data: { id: data } };
}

/** FR-5.2 the provider accepts: the listing is reserved and other requesters are told. */
export async function acceptRequestAction(requestId: string): Promise<ActionResult> {
  const supabase = await createClient();
  return runRequestTransition(requestId, "accept", () => supabase.rpc("exchange_accept_request", { p_request: requestId }));
}

export async function declineRequestAction(requestId: string): Promise<ActionResult> {
  const supabase = await createClient();
  return runRequestTransition(requestId, "decline", () => supabase.rpc("exchange_decline_request", { p_request: requestId }));
}

export async function withdrawRequestAction(requestId: string): Promise<ActionResult> {
  const supabase = await createClient();
  return runRequestTransition(requestId, "withdraw", () => supabase.rpc("exchange_withdraw_request", { p_request: requestId }));
}

/** Either side cancels an accepted exchange; the listing becomes available again. */
export async function cancelExchangeAction(requestId: string, reason: string): Promise<ActionResult> {
  const supabase = await createClient();
  return runRequestTransition(requestId, "cancel", () =>
    supabase.rpc("exchange_cancel", { p_request: requestId, p_reason: reason.slice(0, 500) }),
  );
}

/** FR-5.3 send a chat message (only on an accepted request). */
export async function sendMessageAction(requestId: string, body: string): Promise<ActionResult<{ id: string }>> {
  const text = body.trim();
  if (!UUID.test(requestId)) return fail("notFound");
  if (text.length === 0 || text.length > 2000) return fail("validation");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("exchange_send_message", { p_request: requestId, p_body: text });
  if (error || !data) return fail(mapDbError(error));
  return { ok: true, data: { id: data } };
}

/** Mark the other side's messages as read (read receipts). */
export async function markMessagesReadAction(requestId: string): Promise<void> {
  if (!UUID.test(requestId)) return;
  const supabase = await createClient();
  await supabase.rpc("mark_messages_read", { p_request_id: requestId });
}

/**
 * FR-6.1 propose (or reschedule) a pickup time. `localValue` is a
 * datetime-local value, read as Dhaka time.
 */
export async function proposePickupAction(requestId: string, localValue: string): Promise<ActionResult> {
  const at = new Date(localInputToIso(localValue));
  if (Number.isNaN(at.getTime())) return fail("validation");
  if (!UUID.test(requestId)) return fail("notFound");
  const ex = await loadExchange(requestId);
  if (!ex) return fail("notFound");
  const action: PickupAction = ex.state.pickup && ex.state.pickup.status !== "cancelled" ? "reschedule" : "propose";
  try {
    assertPickupAction(action, ex.state);
    assertPickupTime(at, { from: new Date(ex.row.available_from as string), until: new Date(ex.row.available_until as string) });
  } catch (e) {
    return guardFailure(e) ?? fail("generic");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("exchange_propose_pickup", { p_request: requestId, p_at: at.toISOString() });
  if (error) return fail(mapDbError(error));
  revalidateExchange(requestId);
  return { ok: true };
}

/** The other side agrees to the proposed time. */
export async function confirmPickupAction(requestId: string): Promise<ActionResult> {
  const supabase = await createClient();
  return (await runPickupTransition(requestId, "confirmTime", () => supabase.rpc("exchange_confirm_pickup", { p_request: requestId }))).result;
}

export async function cancelPickupAction(requestId: string, reason: string): Promise<ActionResult> {
  const supabase = await createClient();
  return (
    await runPickupTransition(requestId, "cancelPickup", () =>
      supabase.rpc("exchange_cancel_pickup", { p_request: requestId, p_reason: reason.slice(0, 500) }),
    )
  ).result;
}

/**
 * FR-5.4 confirm the handover. When both sides have confirmed, the exchange
 * completes: listing collected, impact recorded, reviews unlocked.
 */
export async function confirmHandoverAction(requestId: string): Promise<ActionResult<{ completed: boolean }>> {
  const supabase = await createClient();
  const { result, data } = await runPickupTransition(requestId, "confirmHandover", () =>
    supabase.rpc("exchange_confirm_handover", { p_request: requestId }),
  );
  if (!result.ok) return result;
  return { ok: true, data: { completed: data === "completed" } };
}
