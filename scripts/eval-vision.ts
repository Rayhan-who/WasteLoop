/**
 * Evaluates the FR-3.6 photo classifier on the TrashNet dataset
 * (https://github.com/garythung/trashnet, 2,527 photos in six classes).
 *
 *   npm run eval:vision -- <path-to-unzipped-dataset-resized> [photos-per-class]
 *
 * Uses exactly the prompt, schema and request the app sends
 * (src/lib/ml/vision-prompt.ts). Each photo is one paid Claude API call:
 * the default of 5 per class is 30 calls. Reads ANTHROPIC_API_KEY from the
 * environment or .env.local.
 *
 * TrashNet has no food photos, so it checks the recyclable streams:
 *   glass, metal       → glass_metal
 *   paper, cardboard   → paper_cardboard
 *   plastic            → plastic_recyclable
 *   trash              → reported, not scored (mixed packaging; several answers are reasonable)
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { requestClassification, type VisionVerdict } from "@/lib/ml/vision-prompt";

const EXPECTED: Record<string, VisionVerdict | null> = {
  glass: "glass_metal",
  metal: "glass_metal",
  paper: "paper_cardboard",
  cardboard: "paper_cardboard",
  plastic: "plastic_recyclable",
  trash: null,
};

const [dir, perClassArg] = process.argv.slice(2);
if (!dir) {
  console.error("Usage: npm run eval:vision -- <dataset-resized folder> [photos-per-class]");
  process.exit(1);
}
const perClass = Math.max(1, Math.min(100, Number(perClassArg ?? 5)));

if (!process.env.ANTHROPIC_API_KEY) {
  try {
    const line = readFileSync(".env.local", "utf8").split(/\r?\n/).find((l) => l.startsWith("ANTHROPIC_API_KEY="));
    if (line) process.env.ANTHROPIC_API_KEY = line.slice("ANTHROPIC_API_KEY=".length).trim();
  } catch {
    // no .env.local
  }
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Set ANTHROPIC_API_KEY (environment or .env.local) first.");
  process.exit(1);
}

const anthropic = new Anthropic({ timeout: 60_000, maxRetries: 2 });

// An evenly spaced, repeatable sample from each class.
const jobs: { cls: string; file: string }[] = [];
for (const cls of Object.keys(EXPECTED)) {
  const files = readdirSync(join(dir, cls)).filter((f) => f.endsWith(".jpg")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  const step = Math.max(1, Math.floor(files.length / perClass));
  for (let i = 0; i < perClass && i * step < files.length; i++) jobs.push({ cls, file: files[i * step] });
}
console.log(`Classifying ${jobs.length} TrashNet photos (${perClass} per class)…\n`);

type Row = { cls: string; file: string; verdict: VisionVerdict | "error"; confidence: number; items: string; ms: number };
const rows: Row[] = [];
let next = 0;
async function worker() {
  while (next < jobs.length) {
    const job = jobs[next++];
    const started = Date.now();
    try {
      const data = readFileSync(join(dir, job.cls, job.file)).toString("base64");
      const r = await requestClassification(anthropic, { type: "base64", media_type: "image/jpeg", data }, "en");
      rows.push({ ...job, verdict: r?.category ?? "error", confidence: r?.confidence ?? 0, items: r?.items ?? "(no usable answer)", ms: Date.now() - started });
    } catch (e) {
      rows.push({ ...job, verdict: "error", confidence: 0, items: e instanceof Error ? e.message.slice(0, 80) : "error", ms: Date.now() - started });
    }
    const r = rows[rows.length - 1];
    const mark = EXPECTED[r.cls] === null ? "·" : r.verdict === EXPECTED[r.cls] ? "✔" : "✖";
    console.log(`${mark} ${r.cls.padEnd(9)} ${r.file.padEnd(16)} → ${r.verdict.padEnd(18)} ${r.confidence.toFixed(2)}  ${r.items}`);
  }
}
await Promise.all([worker(), worker(), worker()]);

console.log("\nPer class:");
let right = 0;
let scored = 0;
for (const [cls, want] of Object.entries(EXPECTED)) {
  const mine = rows.filter((r) => r.cls === cls);
  const spread = Object.entries(
    mine.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.verdict]: (acc[r.verdict] ?? 0) + 1 }), {}),
  )
    .map(([v, n]) => `${v} ${n}`)
    .join(", ");
  if (want) {
    const ok = mine.filter((r) => r.verdict === want).length;
    right += ok;
    scored += mine.length;
    console.log(`  ${cls.padEnd(9)} ${ok}/${mine.length} correct   (${spread})`);
  } else {
    console.log(`  ${cls.padEnd(9)} not scored    (${spread})`);
  }
}
const times = rows.map((r) => r.ms).sort((a, b) => a - b);
console.log(`\nAccuracy on scored classes: ${right}/${scored} (${Math.round((100 * right) / Math.max(1, scored))}%)`);
console.log(`Median time per photo: ${(times[Math.floor(times.length / 2)] / 1000).toFixed(1)} s`);
console.log(`Errors: ${rows.filter((r) => r.verdict === "error").length}`);
