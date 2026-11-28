/**
 * Evaluates the free in-browser photo classifier (FR-3.6) on the TrashNet
 * dataset (https://github.com/garythung/trashnet, 2,527 photos, six classes).
 *
 *   npm run eval:vision -- <path-to-unzipped-dataset-resized> [photos-per-class|all] [--split dev|test] [--verbose]
 *
 * --split: odd-numbered photos are the dev half (tune descriptions on it),
 * even-numbered the test half (report on it). Default: both.
 *
 * Runs locally and costs nothing: the same MobileCLIP image model, label
 * file (public/ml/waste-labels.json) and scoring (src/lib/ml/clip/score.ts)
 * the browser uses.
 *
 * TrashNet has no food photos, so it checks the recyclable streams:
 *   glass, metal       → glass_metal
 *   paper, cardboard   → paper_cardboard
 *   plastic            → plastic_recyclable
 *   trash              → reported, not scored (mixed packaging; several answers are reasonable)
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { AutoProcessor, CLIPVisionModelWithProjection, RawImage } from "@huggingface/transformers";
import { CLIP_MODEL, CLIP_VISION_DTYPE } from "@/lib/ml/clip/prompts";
import { decodeLabels, scoreImage, type LabelFile, type Verdict } from "@/lib/ml/clip/score";

const EXPECTED: Record<string, Verdict | null> = {
  glass: "glass_metal",
  metal: "glass_metal",
  paper: "paper_cardboard",
  cardboard: "paper_cardboard",
  plastic: "plastic_recyclable",
  trash: null,
};

const [dir, perClassArg = "50"] = process.argv.slice(2);
if (!dir) {
  console.error("Usage: npm run eval:vision -- <dataset-resized folder> [photos-per-class|all]");
  process.exit(1);
}
const perClass = perClassArg === "all" ? Infinity : Math.max(1, Number(perClassArg));
const verbose = process.argv.includes("--verbose");
const splitArg = process.argv[process.argv.indexOf("--split") + 1];
const split = process.argv.includes("--split") ? splitArg : "all";

const labels = decodeLabels(JSON.parse(readFileSync("public/ml/waste-labels.json", "utf8")) as LabelFile);
const processor = await AutoProcessor.from_pretrained(CLIP_MODEL);
// VISION_DTYPE=fp32|fp16|q4|bnb4 compares image-model sizes; defaults to what the browser uses.
const visionDtype = (process.env.VISION_DTYPE ?? CLIP_VISION_DTYPE) as typeof CLIP_VISION_DTYPE;
const model = await CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: visionDtype });

let right = 0;
let scored = 0;
let unclear = 0;
const started = Date.now();
const lines: string[] = [];
for (const [cls, want] of Object.entries(EXPECTED)) {
  const files = readdirSync(join(dir, cls))
    .filter((f) => f.endsWith(".jpg"))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .filter((f) => {
      const n = Number(f.match(/\d+/)?.[0] ?? 0);
      return split === "dev" ? n % 2 === 1 : split === "test" ? n % 2 === 0 : true;
    });
  const step = Number.isFinite(perClass) ? Math.max(1, Math.floor(files.length / perClass)) : 1;
  const sample = files.filter((_, i) => i % step === 0).slice(0, Number.isFinite(perClass) ? perClass : undefined);

  const spread: Record<string, number> = {};
  let ok = 0;
  for (const f of sample) {
    const image = await RawImage.read(join(dir, cls, f));
    const { image_embeds } = await model(await processor(image));
    const r = scoreImage(image_embeds.data as Float32Array, labels);
    spread[r.verdict] = (spread[r.verdict] ?? 0) + 1;
    if (r.verdict === "unclear") unclear++;
    if (want && r.verdict === want) ok++;
    if (verbose) console.log(`${want ? (r.verdict === want ? "✔" : "✖") : "·"} ${cls}/${f} → ${r.verdict} ${r.confidence.toFixed(2)} (${r.seen.en})`);
  }
  const dist = Object.entries(spread).sort((a, b) => b[1] - a[1]).map(([v, n]) => `${v} ${n}`).join(", ");
  if (want) {
    right += ok;
    scored += sample.length;
    lines.push(`  ${cls.padEnd(9)} ${String(ok).padStart(3)}/${String(sample.length).padEnd(3)} correct (${Math.round((100 * ok) / sample.length)}%)   ${dist}`);
  } else {
    lines.push(`  ${cls.padEnd(9)} not scored          ${dist}`);
  }
}

console.log(`TrashNet (${split}), ${CLIP_MODEL} (image model ${visionDtype}):\n${lines.join("\n")}`);
console.log(`\nAccuracy on scored classes: ${right}/${scored} (${Math.round((100 * right) / scored)}%)`);
console.log(`Shown as "unclear" (no suggestion): ${unclear}`);
console.log(`Time: ${((Date.now() - started) / 1000).toFixed(1)} s`);
