import type { WasteType } from "@/lib/domain";
import type { PromptCategory } from "./prompts";

/**
 * Pure scoring for the free photo classifier (FR-3.6), shared by the browser
 * and the TrashNet evaluation so both measure the same thing.
 *
 * public/ml/waste-labels.json holds one unit-length text embedding per
 * description in ./prompts.ts, stored as int8 (×127) in base64 to keep the
 * file small. A photo's embedding is compared with each description by
 * cosine similarity; each category takes its best-matching description, and
 * a softmax over categories (CLIP's logit scale) gives a confidence.
 */
export type LabelFile = {
  model: string;
  dtype: string;
  dims: number;
  logitScale: number;
  prompts: { category: PromptCategory; en: string; bn: string; e: string }[];
};

export type DecodedLabels = { logitScale: number; prompts: { category: PromptCategory; en: string; bn: string; vec: Float32Array }[] };

export type Verdict = WasteType | "not_supported" | "unclear";

export type ClipResult = {
  verdict: Verdict;
  /** 0–1, softmax probability of the winning category. */
  confidence: number;
  /** The best-matching description, for "what we see". */
  seen: { en: string; bn: string };
  /** Every category with its probability, best first (for evaluation and debugging). */
  ranking: { category: PromptCategory; p: number }[];
};

/** Below this the photo is reported as unclear rather than suggesting a category. */
export const MIN_CONFIDENCE = 0.45;

function base64ToInt8(b64: string): Int8Array {
  const bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
  const out = new Int8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = (bin.charCodeAt(i) << 24) >> 24;
  return out;
}

export function decodeLabels(file: LabelFile): DecodedLabels {
  return {
    logitScale: file.logitScale,
    prompts: file.prompts.map((p) => {
      const q = base64ToInt8(p.e);
      const vec = new Float32Array(q.length);
      let norm = 0;
      for (let i = 0; i < q.length; i++) {
        vec[i] = q[i] / 127;
        norm += vec[i] * vec[i];
      }
      norm = Math.sqrt(norm) || 1;
      for (let i = 0; i < vec.length; i++) vec[i] /= norm;
      return { category: p.category, en: p.en, bn: p.bn, vec };
    }),
  };
}

export function encodeEmbedding(vec: ArrayLike<number>): string {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  const q = new Int8Array(vec.length);
  for (let i = 0; i < vec.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round((vec[i] / norm) * 127)));
  let bin = "";
  for (let i = 0; i < q.length; i++) bin += String.fromCharCode(q[i] & 0xff);
  return typeof btoa === "function" ? btoa(bin) : Buffer.from(bin, "binary").toString("base64");
}

/** Score one image embedding (any length-matched vector; normalised here). */
export function scoreImage(image: ArrayLike<number>, labels: DecodedLabels): ClipResult {
  let norm = 0;
  for (let i = 0; i < image.length; i++) norm += image[i] * image[i];
  norm = Math.sqrt(norm) || 1;

  const best = new Map<PromptCategory, { sim: number; en: string; bn: string }>();
  for (const p of labels.prompts) {
    let sim = 0;
    for (let i = 0; i < p.vec.length; i++) sim += (image[i] / norm) * p.vec[i];
    const cur = best.get(p.category);
    if (!cur || sim > cur.sim) best.set(p.category, { sim, en: p.en, bn: p.bn });
  }

  const entries = [...best.entries()];
  const max = Math.max(...entries.map(([, v]) => v.sim));
  const exps = entries.map(([c, v]) => [c, Math.exp(labels.logitScale * (v.sim - max))] as const);
  const total = exps.reduce((s, [, x]) => s + x, 0);
  const ranking = exps.map(([category, x]) => ({ category, p: x / total })).sort((a, b) => b.p - a.p);

  const top = ranking[0];
  const seen = best.get(top.category)!;
  const verdict: Verdict = top.p < MIN_CONFIDENCE ? "unclear" : top.category;
  return { verdict, confidence: top.p, seen: { en: seen.en, bn: seen.bn }, ranking };
}
