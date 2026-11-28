import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WASTE_TYPES } from "@/lib/domain";
import { LABEL_PROMPTS } from "@/lib/ml/clip/prompts";
import { MIN_CONFIDENCE, decodeLabels, encodeEmbedding, scoreImage, type LabelFile } from "@/lib/ml/clip/score";

const unit = (v: number[]) => {
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
};

describe("on-device photo classifier scoring (FR-3.6)", () => {
  it("int8 encoding round-trips a unit vector closely", () => {
    const v = unit([0.3, -0.7, 0.1, 0.6]);
    const file: LabelFile = { model: "m", dtype: "fp32", dims: 4, logitScale: 100, prompts: [{ category: "glass_metal", en: "x", bn: "x", e: encodeEmbedding(v) }] };
    const back = decodeLabels(file).prompts[0].vec;
    v.forEach((x, i) => assert.ok(Math.abs(x - back[i]) < 0.01));
  });

  it("picks the category of the closest description and reports what it saw", () => {
    const file: LabelFile = {
      model: "m",
      dtype: "fp32",
      dims: 3,
      logitScale: 100,
      prompts: [
        { category: "glass_metal", en: "glass bottles", bn: "কাচের বোতল", e: encodeEmbedding([1, 0, 0]) },
        { category: "plastic_recyclable", en: "plastic bottles", bn: "প্লাস্টিকের বোতল", e: encodeEmbedding([0, 1, 0]) },
        { category: "paper_cardboard", en: "cardboard", bn: "কার্ডবোর্ড", e: encodeEmbedding([0, 0, 1]) },
      ],
    };
    const r = scoreImage([0.9, 0.2, 0.1], decodeLabels(file));
    assert.equal(r.verdict, "glass_metal");
    assert.equal(r.seen.en, "glass bottles");
    assert.ok(r.confidence > 0.99);
    assert.ok(Math.abs(r.ranking.reduce((s, x) => s + x.p, 0) - 1) < 1e-9);
  });

  it("says unclear when no category is confident", () => {
    const file: LabelFile = {
      model: "m",
      dtype: "fp32",
      dims: 2,
      logitScale: 1,
      prompts: [
        { category: "glass_metal", en: "a", bn: "a", e: encodeEmbedding([1, 0]) },
        { category: "plastic_recyclable", en: "b", bn: "b", e: encodeEmbedding([0, 1]) },
        { category: "paper_cardboard", en: "c", bn: "c", e: encodeEmbedding([0.7, 0.7]) },
      ],
    };
    const r = scoreImage([0.6, 0.6], decodeLabels(file));
    assert.ok(r.confidence < MIN_CONFIDENCE);
    assert.equal(r.verdict, "unclear");
  });

  it("the shipped label file matches the descriptions and covers every stream", () => {
    const file = JSON.parse(readFileSync("public/ml/waste-labels.json", "utf8")) as LabelFile;
    assert.equal(file.prompts.length, LABEL_PROMPTS.length, "run npm run ml:labels after editing prompts.ts");
    file.prompts.forEach((p, i) => assert.equal(p.en, LABEL_PROMPTS[i].en));
    for (const w of WASTE_TYPES) assert.ok(file.prompts.some((p) => p.category === w), `no description for ${w}`);
    assert.ok(file.prompts.some((p) => p.category === "not_supported"));
  });
});
