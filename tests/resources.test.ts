import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { WASTE_TYPES } from "@/lib/domain";
import { PATHWAYS_FOR, co2eAvoided, energyPotential, estimatePathways } from "@/lib/impact/resources";

const out = (type: Parameters<typeof estimatePathways>[0], kg: number, pathway: string, resource: string) =>
  estimatePathways(type, kg)
    .find((p) => p.pathway === pathway)
    ?.outputs.find((o) => o.resource === resource)?.amount;

describe("resource estimates for organisations", () => {
  it("1 tonne of food waste: 120 m³ biogas → 252 kWh, or 4.5 LPG cylinders", () => {
    assert.equal(out("edible_food", 1000, "digestion", "biogas"), 120);
    assert.equal(out("edible_food", 1000, "digestion", "electricity"), 252);
    assert.equal(out("edible_food", 1000, "digestion", "lpgCylinders"), 4.5);
  });

  it("food: meals first, then compost as an alternative", () => {
    assert.equal(estimatePathways("edible_food", 10)[0].pathway, "feedPeople");
    assert.equal(out("edible_food", 10, "feedPeople", "meals"), 25);
    assert.equal(out("edible_food", 10, "composting", "compost"), 3);
  });

  it("other organics, plastic and cooking oil", () => {
    assert.equal(out("organic_compostable", 100, "digestion", "biogas"), 8);
    assert.equal(out("organic_compostable", 100, "composting", "compost"), 40);
    assert.equal(out("plastic_recyclable", 100, "recycling", "recycledPlastic"), 85);
    assert.equal(out("energy_feedstock", 100, "biodiesel", "biodiesel"), 100);
    assert.equal(out("energy_feedstock", 100, "biodiesel", "electricity"), 300);
  });

  it("paper and glass/metal", () => {
    assert.equal(out("paper_cardboard", 100, "paperRecycling", "recycledPaper"), 80);
    assert.equal(out("paper_cardboard", 100, "composting", "compost"), 30);
    assert.equal(out("glass_metal", 100, "glassMetalRecycling", "recycledGlassMetal"), 90);
    assert.equal(co2eAvoided("paper_cardboard", 10), 9);
    assert.equal(co2eAvoided("glass_metal", 10), 6);
  });

  it("every stream has at least one pathway, and bad input gives zeros", () => {
    for (const w of WASTE_TYPES) assert.ok(PATHWAYS_FOR[w].length > 0);
    for (const kg of [-5, Number.NaN, 0]) {
      assert.ok(estimatePathways("edible_food", kg).every((p) => p.outputs.every((o) => o.amount === 0)));
    }
  });

  it("CO₂ avoided", () => {
    assert.equal(co2eAvoided("edible_food", 100), 50);
    assert.equal(co2eAvoided("plastic_recyclable", 10), 15);
    assert.equal(co2eAvoided("energy_feedstock", 10), 21);
  });

  it("dashboard potential: electricity and gas are alternatives of the same biogas", () => {
    const p = energyPotential({ edible_food: 1000, organic_compostable: 500, energy_feedstock: 10, plastic_recyclable: 20 });
    assert.equal(p.biogasM3, 160); // 120 + 40
    assert.equal(p.electricityKwh, 366); // 160 × 2.1 + 10 L × 3
    assert.equal(p.lpgCylinders, 6); // 160 × 0.45 / 12
    assert.equal(p.co2eKg, 801); // 500 + 250 + 21 + 30
  });
});
