import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { KG_PER_MEAL, toKg } from "@/lib/impact/conversion";

/** Same cases as the SQL test in tests/db/exchange.test.ts, so the two tables cannot drift apart. */
describe("kg conversion (FR-10.x)", () => {
  it("matches the documented table", () => {
    assert.equal(toKg(10, "kg", "edible_food"), 10);
    assert.equal(toKg(10, "litre", "energy_feedstock"), 9.2);
    assert.equal(toKg(10, "litre", "organic_compostable"), 10);
    assert.equal(toKg(10, "item", "edible_food"), 4);
    assert.equal(toKg(10, "item", "plastic_recyclable"), 0.5);
    assert.equal(toKg(10, "bag", "plastic_recyclable"), 20);
    assert.equal(toKg(10, "bag", "organic_compostable"), 50);
    assert.equal(toKg(10, "item", "paper_cardboard"), 2);
    assert.equal(toKg(10, "bag", "paper_cardboard"), 30);
    assert.equal(toKg(10, "item", "glass_metal"), 2.5);
    assert.equal(toKg(10, "bag", "glass_metal"), 50);
  });

  it("one meal is 0.4 kg", () => assert.equal(KG_PER_MEAL, 0.4));
});
