import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { CheckoutRequest, PaymentOutcome, PaymentProvider, VerifiedCallback } from "./types";

/**
 * Mock payment provider. Its "gateway" is the page /payments/mock/[id],
 * where the payer chooses to succeed or fail. Outcomes are delivered as
 * HMAC-signed callbacks exactly like a real gateway's, so the callback path
 * (verify → record) is the same code a real provider will use.
 */
type MockPayload = { transactionId: string; outcome: PaymentOutcome; ts: number; nonce: string; sig: string };

const MAX_AGE_MS = 10 * 60 * 1000;

function secret(): string {
  const s = process.env.PAYMENT_MOCK_SECRET ?? process.env.CRON_SECRET;
  if (!s) throw new Error("Set PAYMENT_MOCK_SECRET (or CRON_SECRET) to use the mock payment provider.");
  return s;
}

function sign(p: Omit<MockPayload, "sig">): string {
  return createHmac("sha256", secret()).update(`${p.transactionId}|${p.outcome}|${p.ts}|${p.nonce}`).digest("hex");
}

export class MockProvider implements PaymentProvider {
  readonly name = "mock";

  async createCheckout(req: CheckoutRequest): Promise<{ redirectUrl: string }> {
    return { redirectUrl: `/payments/mock/${req.transactionId}` };
  }

  /** What the mock gateway sends back after the payer's choice. */
  signedCallback(transactionId: string, outcome: PaymentOutcome): MockPayload {
    const base = { transactionId, outcome, ts: Date.now(), nonce: randomBytes(8).toString("hex") };
    return { ...base, sig: sign(base) };
  }

  async verifyCallback(payload: unknown): Promise<VerifiedCallback | null> {
    const p = payload as Partial<MockPayload> | null;
    if (!p || typeof p.transactionId !== "string" || (p.outcome !== "paid" && p.outcome !== "failed")) return null;
    if (typeof p.ts !== "number" || typeof p.nonce !== "string" || typeof p.sig !== "string") return null;
    if (Math.abs(Date.now() - p.ts) > MAX_AGE_MS) return null;
    const expected = Buffer.from(sign({ transactionId: p.transactionId, outcome: p.outcome, ts: p.ts, nonce: p.nonce }), "hex");
    const given = Buffer.from(p.sig, "hex");
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    return { transactionId: p.transactionId, status: p.outcome, providerRef: `mock_${p.nonce}` };
  }

  async getStatus(): Promise<"unknown"> {
    return "unknown";
  }
}
