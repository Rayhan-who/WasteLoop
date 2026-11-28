import "server-only";
import type { ListingStatus } from "@/lib/domain";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import type { ExchangeState, PickupStatus, RequestStatus, Side } from "./transitions";

export type ExchangeRow = NonNullable<Awaited<ReturnType<typeof fetchExchange>>>;

async function fetchExchange(requestId: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_requests", { p_request: requestId });
  return data?.[0] ?? null;
}

/**
 * One exchange as the current user sees it (via my_requests, so only the two
 * parties get a row), plus the state-machine view used by the guards.
 */
export async function loadExchange(requestId: string): Promise<{ row: ExchangeRow; state: ExchangeState; userId: string } | null> {
  const [user, row] = await Promise.all([getCurrentUser(), fetchExchange(requestId)]);
  if (!user || !row || !row.request_id) return null;
  return { row, state: toState(row, user.id), userId: user.id };
}

export function toState(row: ExchangeRow, userId: string): ExchangeState {
  const side = row.side as Side;
  return {
    side,
    requestStatus: row.request_status as RequestStatus,
    listingStatus: row.listing_status as ListingStatus,
    forSale: row.offer_type === "for_sale",
    paid: Boolean(row.paid),
    availableUntil: new Date(row.available_until as string),
    pickup:
      row.pickup_status && row.pickup_at
        ? {
            status: row.pickup_status as PickupStatus,
            proposedByMe: row.pickup_proposed_by === userId,
            scheduledAt: new Date(row.pickup_at),
            myHandoverConfirmed: side === "provider" ? Boolean(row.provider_confirmed) : Boolean(row.taker_confirmed),
          }
        : null,
  };
}
