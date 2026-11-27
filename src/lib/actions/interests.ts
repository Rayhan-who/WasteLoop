"use server";

import { revalidatePath } from "next/cache";
import { toEwkt } from "@/lib/geo/bounds";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/validation/common";
import { interestSchema, type InterestInput } from "@/lib/validation/interest";
import { fail, type ActionResult } from "./result";

const MAX_INTERESTS = 20;

/** FR-4.3 save an interest: "tell me about new X within N km of here". */
export async function createInterestAction(input: InterestInput): Promise<ActionResult<{ id: string }>> {
  const parsed = interestSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");
  const supabase = await createClient();

  const { count } = await supabase.from("saved_interests").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  if ((count ?? 0) >= MAX_INTERESTS) return fail("notAllowed");

  const v = parsed.data;
  const { data, error } = await supabase
    .from("saved_interests")
    .insert({
      user_id: user.id,
      label: v.label ?? null,
      waste_types: v.wasteTypes,
      offer_types: v.offerTypes,
      max_distance_km: v.maxDistanceKm,
      centre_point: toEwkt({ lat: v.lat, lng: v.lng }),
      is_active: true,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("createInterestAction", error);
    return fail("generic");
  }
  revalidatePath("/interests");
  return { ok: true, data: { id: data.id } };
}

/** Pause or resume alerts for an interest. RLS limits this to the owner. */
export async function setInterestActiveAction(id: string, active: boolean): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("saved_interests")
    .update({ is_active: active }, { count: "exact" })
    .eq("id", id)
    .eq("user_id", user.id);
  if (error || count === 0) return fail(error ? "generic" : "notFound");
  revalidatePath("/interests");
  return { ok: true };
}

export async function deleteInterestAction(id: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");
  const supabase = await createClient();
  const { error, count } = await supabase.from("saved_interests").delete({ count: "exact" }).eq("id", id).eq("user_id", user.id);
  if (error || count === 0) return fail(error ? "generic" : "notFound");
  revalidatePath("/interests");
  return { ok: true };
}
