"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { fieldErrors, msg, optionalText, requiredText } from "@/lib/validation/common";
import { fail, type ActionResult } from "./result";

const verificationSchema = z.object({
  legalName: requiredText(160, 2),
  registrationNumber: optionalText(60),
  documentPath: z.string(msg("required")).min(1, msg("required")).max(300),
});

/**
 * FR-2.1 submit (or resubmit) the user's organisation for verification.
 * The document is already in the private verification-docs bucket under the
 * user's own folder. The organisations_guard trigger only lets owners move
 * to "pending" — never approve themselves — and sends an approved
 * organisation back to review if its legal details change.
 */
export async function submitVerificationAction(input: z.input<typeof verificationSchema>): Promise<ActionResult> {
  const parsed = verificationSchema.safeParse(input);
  if (!parsed.success) return fail("validation", fieldErrors(parsed.error));
  const user = await getCurrentUser();
  if (!user) return fail("sessionExpired");
  if (!parsed.data.documentPath.startsWith(`${user.id}/`)) return fail("validation", { documentPath: "invalid" });

  const supabase = await createClient();
  const { data: existing } = await supabase.from("organisations").select("id, verification_status").eq("owner_id", user.id).maybeSingle();
  const fields = {
    legal_name: parsed.data.legalName,
    registration_number: parsed.data.registrationNumber ?? null,
    document_path: parsed.data.documentPath,
  };

  const { error } = existing
    ? await supabase
        .from("organisations")
        .update({
          ...fields,
          ...(["unsubmitted", "rejected", "more_info"].includes(existing.verification_status) ? { verification_status: "pending" as const } : {}),
        })
        .eq("id", existing.id)
    : await supabase.from("organisations").insert({ ...fields, owner_id: user.id, verification_status: "pending" });
  if (error) {
    console.error("submitVerificationAction", error);
    return fail("generic");
  }
  revalidatePath("/settings");
  return { ok: true };
}
