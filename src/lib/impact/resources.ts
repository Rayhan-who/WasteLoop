import type { WasteType } from "@/lib/domain";
import { KG_PER_MEAL } from "@/lib/impact/conversion";

/**
 * Resource-recovery estimates for organisations: how much electricity,
 * cooking gas, compost, biodiesel or recycled plastic a quantity of waste
 * could become, and the CO₂ it keeps out of the air.
 *
 * These are planning estimates built from typical published values, not
 * measurements. Real yields depend on moisture, contamination and the
 * plant. Every factor is listed here and shown to users on the Impact page,
 * so the numbers can be checked and refined in one place.
 *
 * Each pathway is an ALTERNATIVE use of the same waste: a kilogram that is
 * digested cannot also be composted, so pathway outputs are never added up.
 */
export const RESOURCE_FACTORS = {
  /** m³ of biogas per kg of wet waste in an anaerobic digester (≈120 m³/t food waste, ≈80 m³/t mixed organics). */
  biogasM3PerKg: { edible_food: 0.12, organic_compostable: 0.08 } as Partial<Record<WasteType, number>>,
  /** Biogas holds ≈6 kWh/m³; a generator (CHP) turns ≈35% of that into electricity. */
  biogasKwhPerM3: 6,
  generatorEfficiency: 0.35,
  /** 1 m³ of biogas replaces ≈0.45 kg of LPG for cooking. */
  lpgKgPerBiogasM3: 0.45,
  /** A standard Bangladeshi household LPG cylinder. */
  lpgCylinderKg: 12,
  /** Finished compost per kg of input (most of the weight is water lost during composting). */
  compostKgPerKg: { edible_food: 0.3, organic_compostable: 0.4, paper_cardboard: 0.3 } as Partial<Record<WasteType, number>>,
  /** Clean recycled plastic (flakes / pellets) per kg collected, after sorting and washing losses. */
  recycledPlasticKgPerKg: 0.85,
  /** Recycled paper pulp per kg of paper and cardboard collected (fibre losses, contamination). */
  recycledPaperKgPerKg: 0.8,
  /** Glass cullet / metal scrap ready for the furnace per kg collected. */
  recycledGlassMetalKgPerKg: 0.9,
  /** Litres of biodiesel per kg of used cooking oil. */
  biodieselLitresPerKg: 1.0,
  /** Electricity from a litre of biodiesel in a diesel generator (≈9.2 kWh/L × ≈33%). */
  biodieselKwhPerLitre: 3.0,
  /**
   * kg CO₂-equivalent avoided per kg diverted: methane from landfilled
   * organics, virgin plastic not produced, fossil diesel not burned.
   * Deliberately conservative.
   */
  co2eKgPerKg: {
    edible_food: 0.5,
    organic_compostable: 0.5,
    plastic_recyclable: 1.5,
    energy_feedstock: 2.1,
    paper_cardboard: 0.9,
    glass_metal: 0.6,
  } as Record<WasteType, number>,
} as const;

export const RESOURCES = ["meals", "biogas", "electricity", "lpgCylinders", "compost", "recycledPlastic", "recycledPaper", "recycledGlassMetal", "biodiesel"] as const;
export type Resource = (typeof RESOURCES)[number];

export const PATHWAYS = ["feedPeople", "digestion", "composting", "recycling", "paperRecycling", "glassMetalRecycling", "biodiesel"] as const;
export type Pathway = (typeof PATHWAYS)[number];

export type ResourceAmount = { resource: Resource; amount: number };
export type PathwayEstimate = { pathway: Pathway; outputs: ResourceAmount[] };

/** Which pathways make sense for each waste stream, best use first. */
export const PATHWAYS_FOR: Record<WasteType, Pathway[]> = {
  edible_food: ["feedPeople", "digestion", "composting"],
  organic_compostable: ["digestion", "composting"],
  plastic_recyclable: ["recycling"],
  energy_feedstock: ["biodiesel"],
  paper_cardboard: ["paperRecycling", "composting"],
  glass_metal: ["glassMetalRecycling"],
};

const F = RESOURCE_FACTORS;
const round = (v: number, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits;

/** Electricity (kWh) from a volume of biogas. */
export const biogasToKwh = (m3: number) => m3 * F.biogasKwhPerM3 * F.generatorEfficiency;
/** 12 kg LPG cylinders replaced by a volume of biogas. */
export const biogasToCylinders = (m3: number) => (m3 * F.lpgKgPerBiogasM3) / F.lpgCylinderKg;

function pathwayOutputs(pathway: Pathway, type: WasteType, kg: number): ResourceAmount[] {
  switch (pathway) {
    case "feedPeople":
      return [{ resource: "meals", amount: Math.floor(kg / KG_PER_MEAL) }];
    case "digestion": {
      const m3 = kg * (F.biogasM3PerKg[type] ?? 0);
      return [
        { resource: "biogas", amount: round(m3) },
        { resource: "electricity", amount: round(biogasToKwh(m3)) },
        { resource: "lpgCylinders", amount: round(biogasToCylinders(m3)) },
      ];
    }
    case "composting":
      return [{ resource: "compost", amount: round(kg * (F.compostKgPerKg[type] ?? 0)) }];
    case "recycling":
      return [{ resource: "recycledPlastic", amount: round(kg * F.recycledPlasticKgPerKg) }];
    case "paperRecycling":
      return [{ resource: "recycledPaper", amount: round(kg * F.recycledPaperKgPerKg) }];
    case "glassMetalRecycling":
      return [{ resource: "recycledGlassMetal", amount: round(kg * F.recycledGlassMetalKgPerKg) }];
    case "biodiesel": {
      const litres = kg * F.biodieselLitresPerKg;
      return [
        { resource: "biodiesel", amount: round(litres) },
        { resource: "electricity", amount: round(litres * F.biodieselKwhPerLitre) },
      ];
    }
  }
}

/** Every sensible use of `kg` of this waste stream, best use first. */
export function estimatePathways(type: WasteType, kg: number): PathwayEstimate[] {
  const safeKg = Number.isFinite(kg) && kg > 0 ? kg : 0;
  return PATHWAYS_FOR[type].map((pathway) => ({ pathway, outputs: pathwayOutputs(pathway, type, safeKg) }));
}

/** kg CO₂e avoided by diverting `kg` of this stream from landfill / virgin production. */
export function co2eAvoided(type: WasteType, kg: number): number {
  return round(Math.max(0, kg) * F.co2eKgPerKg[type], 1);
}

/**
 * Headline potential for a mix of streams, for the organisation dashboard:
 * organics digested and cooking oil turned into biodiesel. Electricity and
 * cooking gas are two uses of the same biogas, so callers must present them
 * as "or", never add them.
 */
export function energyPotential(kgByStream: Partial<Record<WasteType, number>>) {
  const biogas = (["edible_food", "organic_compostable"] as const).reduce((s, t) => s + (kgByStream[t] ?? 0) * (F.biogasM3PerKg[t] ?? 0), 0);
  const biodiesel = (kgByStream.energy_feedstock ?? 0) * F.biodieselLitresPerKg;
  return {
    biogasM3: round(biogas),
    /** All biogas to electricity, plus biodiesel in a generator. */
    electricityKwh: round(biogasToKwh(biogas) + biodiesel * F.biodieselKwhPerLitre),
    /** All biogas used for cooking instead. */
    lpgCylinders: round(biogasToCylinders(biogas)),
    biodieselLitres: round(biodiesel),
    co2eKg: round(
      (Object.entries(kgByStream) as [WasteType, number][]).reduce((s, [t, kg]) => s + co2eAvoided(t, kg ?? 0), 0),
      1,
    ),
  };
}
