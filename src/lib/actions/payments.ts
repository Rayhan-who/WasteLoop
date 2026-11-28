"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { loadExchange } from "@/lib/exchange/load";
import { InvalidTransitionError, assertPickupAction } from "@/lib/exchange/transitions";
import { publicEnv } from "@/lib/env";
import { getMockProvider, getPaymentProvider, handlePaymentCallback } from "@/lib/payments";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { mapDbError } from "./db-errors";
import { fail, type ActionResult } from "./result";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function origin(): Promise<string> {
  const h = await headers();
  return h.get("origin") ?? publicEnv.siteUrl;
}

/**
 * FR-7.1 start paying for a for-sale exchange. Free and donation listings
 * never get here (FR-7.3): the guard, payment_start() and the database
 * constraints all refuse them. A failure here never blocks the rest of the
 * exchange (§4.3) — the payer can simply try again.
 */
export async function startPaymentAction(requestId: string): Promise<ActionResult<{ redirectUrl: string }>> {
  if (!UUID.test(requestId)) return fail("notFound");
  const ex = await loadExchange(requestId);
  if (!ex) return fail("notFound");
  if (!ex.state.forSale) return fail("notForSale");
  try {
    assertPickupAction("pay", ex.state);
  } catch (e) {
    return e instanceof InvalidTransitionError ? fail(ex.state.paid ? "alreadyPaid" : "notAllowed") : fail("generic");
  }

  try {
    const provider = getPaymentProvider();
    const supabase = await createClient();
    const { data: transactionId, error } = await supabase.rpc("payment_start", { p_request: requestId, p_provider: provider.name });
    if (error || !transactionId) return fail(mapDbError(error));
    const { redirectUrl } = await provider.createCheckout({
      transactionId,
      amount: Number(ex.row.price_amount),
      currency: ex.row.currency ?? "BDT",
      description: ex.row.listing_title ?? "WasteLoop listing",
      returnUrl: `${await origin()}/requests/${requestId}`,
    });
    return { ok: true, data: { redirectUrl } };
  } catch (e) {
    console.error("startPaymentAction", e);
    return fail("paymentFailed");
  }
}

/**
 * Mock gateway only: the payer's choice on /payments/mock/[id]. Produces a
 * signed callback and runs it through the same verification path a real
 * gateway's webhook uses.
 */
export async function completeMockPaymentAction(transactionId: string, outcome: "paid" | "failed"): Promise<ActionResult<{ requestId: string; status: "paid" | "failed" }>> {
  if (!UUID.test(transactionId)) return fail("notFound");
  const mock = getMockProvider();
  if (!mock) return fail("notAllowed");
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");

  // Only the payer can act on their own pending transaction (RLS: payer/payee can read it).
  const supabase = await createClient();
  const { data: tx } = await supabase.from("transactions").select("id, payer_id, status").eq("id", transactionId).maybeSingle();
  if (!tx || tx.payer_id !== user.id) return fail("notFound");
  if (tx.status === "paid") return fail("alreadyPaid");

  try {
    const result = await handlePaymentCallback(mock.signedCallback(transactionId, outcome));
    if (!result) return fail("paymentFailed");
    revalidatePath(`/requests/${result.requestId}`);
    revalidatePath("/requests");
    return { ok: true, data: result };
  } catch (e) {
    console.error("completeMockPaymentAction", e);
    return fail("paymentFailed");
  }
}
