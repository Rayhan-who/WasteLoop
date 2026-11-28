/**
 * Builds public/ml/waste-labels.json for the free in-browser photo
 * classifier (FR-3.6): one text embedding per description in
 * src/lib/ml/clip/prompts.ts, from the same MobileCLIP model the browser
 * uses. Phones then only download the small image half of the model.
 *
 *   npm run ml:labels
 *
 * Runs locally with onnxruntime; downloads the text model (~43 MB) once.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { AutoTokenizer, CLIPTextModelWithProjection } from "@huggingface/transformers";
import { CLIP_MODEL, CLIP_TEXT_DTYPE, LABEL_PROMPTS } from "@/lib/ml/clip/prompts";
import { encodeEmbedding, type LabelFile } from "@/lib/ml/clip/score";

const tokenizer = await AutoTokenizer.from_pretrained(CLIP_MODEL);
const model = await CLIPTextModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: CLIP_TEXT_DTYPE });

const inputs = tokenizer(
  LABEL_PROMPTS.map((p) => p.text),
  { padding: "max_length", truncation: true },
);
const { text_embeds } = await model(inputs);
const [count, dims] = text_embeds.dims as [number, number];
const data = text_embeds.data as Float32Array;

const file: LabelFile = {
  model: CLIP_MODEL,
  dtype: CLIP_TEXT_DTYPE,
  dims,
  // CLIP's learned temperature; MobileCLIP, like OpenAI CLIP, converges to 100.
  logitScale: 100,
  prompts: LABEL_PROMPTS.map((p, i) => ({ category: p.category, en: p.en, bn: p.bn, e: encodeEmbedding(data.subarray(i * dims, (i + 1) * dims)) })),
};

mkdirSync("public/ml", { recursive: true });
writeFileSync("public/ml/waste-labels.json", JSON.stringify(file) + "\n");
console.log(`Wrote public/ml/waste-labels.json: ${count} descriptions × ${dims} dims, ${(JSON.stringify(file).length / 1024).toFixed(1)} KB`);
