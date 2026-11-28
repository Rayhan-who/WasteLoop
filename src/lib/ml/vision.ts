import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { requestClassification, type VisionResult } from "./vision-prompt";

export { MIN_CONFIDENCE, VISION_MODEL, isWasteType, type VisionResult, type VisionVerdict } from "./vision-prompt";

/**
 * FR-3.6 photo → waste category, using Claude's vision.
 *
 * The listing photo (already uploaded to the public listing-photos bucket) is
 * sent to Claude by URL with a short description of WasteLoop's streams
 * (./vision-prompt.ts). The answer is constrained to a JSON schema and
 * validated again with zod, so nothing the model writes reaches the UI
 * unchecked. The result is only a suggestion: the provider always confirms
 * or picks the category themselves.
 *
 * Needs ANTHROPIC_API_KEY (server-only) and ML_SUGGEST_CATEGORY=true.
 */

let client: Anthropic | null = null;
function getClient(): Anthropic | null {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  // Fail fast: the wizard simply shows no suggestion if this is slow.
  client ??= new Anthropic({ timeout: 30_000, maxRetries: 1 });
  return client;
}

export function isVisionConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

/** Classify one listing photo by URL. Returns null on any failure, so callers fall back to manual choice. */
export async function classifyWastePhoto(photoUrl: string, locale: "bn" | "en"): Promise<VisionResult | null> {
  const anthropic = getClient();
  if (!anthropic) return null;
  try {
    return await requestClassification(anthropic, { type: "url", url: photoUrl }, locale);
  } catch (error) {
    if (error instanceof Anthropic.APIError) console.error(`vision: API error ${error.status}: ${error.message}`);
    else console.error("vision: failed", error instanceof Error ? error.message : error);
    return null;
  }
}
