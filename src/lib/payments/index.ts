import "server-only";
import { serverEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MockProvider } from "./mock";
import type { PaymentProvider } from "./types";

/**
 * Payment provider selection (PAYMENT_PROVIDER). Only "mock" is implemented.
 * A real gateway is added by implementing PaymentProvider in this folder and
 * returning it here (README → Payments).
 */
let provider: PaymentProvider | undefined;

export function getPaymentProvider(): PaymentProvider {
  if (provider) return provider;
  switch (serverEnv.paymentProvider) {
    case "mock":
      provider = new MockProvider();
      return provider;
    default:
      throw new Error(`Unknown PAYMENT_PROVIDER "${serverEnv.paymentProvider}". Only "mock" is implemented.`);
  }
}

export function getMockProvider(): MockProvider | null {
  const p = getPaymentProvider();
  return p instanceof MockProvider ? p : null;
}

/**
 * Handle a payment provider's callback: verify it with the provider, then
 * record the outcome. This is a trusted server-to-server path (like a
 * webhook), so it uses the service-role client to call
 * payment_record_result(), which clients cannot execute. Returns the
 * request id, or null if the callback was not genuine.
 */
export async function handlePaymentCallback(payload: unknown): Promise<{ requestId: string; status: "paid" | "failed" } | null> {
  const verified = await getPaymentProvider().verifyCallback(payload);
  if (!verified) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("payment_record_result", {
    p_transaction: verified.transactionId,
    p_status: verified.status,
    p_provider_ref: verified.providerRef,
  });
  if (error || !data) {
    console.error("payment_record_result", error?.message);
    return null;
  }
  return { requestId: data, status: verified.status };
}
