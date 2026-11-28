/**
 * Payment providers (FR-7.1). WasteLoop never holds money: a provider takes
 * the payment and tells us the outcome through a verified callback.
 *
 * Today only the mock provider exists (PAYMENT_PROVIDER=mock). A real
 * Bangladeshi gateway (SSLCommerz or bKash) implements this same interface;
 * see README → Payments.
 */
export type PaymentOutcome = "paid" | "failed";

export type CheckoutRequest = {
  transactionId: string;
  amount: number;
  currency: string;
  description: string;
  /** Absolute URL to come back to after the gateway. */
  returnUrl: string;
};

export type VerifiedCallback = {
  transactionId: string;
  status: PaymentOutcome;
  providerRef: string;
};

export interface PaymentProvider {
  readonly name: string;
  /** Start a checkout; returns where to send the payer. */
  createCheckout(req: CheckoutRequest): Promise<{ redirectUrl: string }>;
  /** Verify a callback (signature, amount, …). Returns null if it is not genuine. */
  verifyCallback(payload: unknown): Promise<VerifiedCallback | null>;
  /** Ask the provider for the current status of a transaction. */
  getStatus(transactionId: string): Promise<PaymentOutcome | "pending" | "unknown">;
}
