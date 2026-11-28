import type { QuantityUnit, WasteType } from "@/lib/domain";

/**
 * Kilogram conversion for impact tracking (FR-10.x). Mirrors the SQL
 * function public.quantity_to_kg (migration 013); tests check both agree.
 * Listings record quantity in kg, litres, items or bags; impact is in kg.
 *
 * | Unit  | Rule                                                        |
 * |-------|-------------------------------------------------------------|
 * | kg    | as entered                                                  |
 * | litre | 0.92 kg for energy feedstock (used cooking oil), else 1 kg  |
 * | item  | 0.4 kg edible food (≈ one meal), 0.05 kg plastic, else 0.5  |
 * | bag   | 2 kg plastic (light, bulky), else 5 kg                      |
 */
export const KG_PER_UNIT: Record<QuantityUnit, (type: WasteType) => number> = {
  kg: () => 1,
  litre: (type) => (type === "energy_feedstock" ? 0.92 : 1),
  item: (type) => (type === "edible_food" ? 0.4 : type === "plastic_recyclable" ? 0.05 : 0.5),
  bag: (type) => (type === "plastic_recyclable" ? 2 : 5),
};

export function toKg(value: number, unit: QuantityUnit, type: WasteType): number {
  return Math.round(value * KG_PER_UNIT[unit](type) * 100) / 100;
}

/** One meal ≈ 0.4 kg of food (the same figure as the "item" rule above). */
export const KG_PER_MEAL = 0.4;
