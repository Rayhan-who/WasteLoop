import { NextResponse, type NextRequest } from "next/server";
import { handlePaymentCallback } from "@/lib/payments";

/**
 * Payment provider webhook (FR-7.1). A real gateway (SSLCommerz IPN, bKash
 * callback) POSTs here server-to-server; the provider adapter verifies the
 * payload before anything is recorded. Not behind the login proxy (/api is
 * excluded), because gateways have no user session.
 */
export async function POST(request: NextRequest) {
  let payload: unknown;
  try {
    const type = request.headers.get("content-type") ?? "";
    payload = type.includes("application/json") ? await request.json() : Object.fromEntries(await request.formData());
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const result = await handlePaymentCallback(payload);
  if (!result) return NextResponse.json({ ok: false }, { status: 400 });
  return NextResponse.json({ ok: true, status: result.status });
}
