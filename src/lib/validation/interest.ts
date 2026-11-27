import { z } from "zod";
import { LISTING_OFFER_TYPES, WASTE_TYPES } from "@/lib/domain";
import { isInBangladesh } from "@/lib/geo/bounds";
import { msg, optionalText } from "./common";

const point = {
  lat: z.number(msg("locationRequired")),
  lng: z.number(msg("locationRequired")),
};

/** A saved interest (FR-4.3): streams and offers (empty = any), a centre and a radius. */
export const interestSchema = z
  .object({
    label: optionalText(80),
    wasteTypes: z.array(z.enum(WASTE_TYPES)).max(WASTE_TYPES.length),
    offerTypes: z.array(z.enum(LISTING_OFFER_TYPES)).max(LISTING_OFFER_TYPES.length),
    maxDistanceKm: z.number(msg("invalid")).min(1, msg("invalid")).max(200, msg("invalid")),
    ...point,
  })
  .refine((v) => isInBangladesh(v), { ...msg("outsideBangladesh"), path: ["lat"] });

export type InterestInput = z.input<typeof interestSchema>;

/** The user's own coarse area (profiles.approx_point), used as the default search centre. */
export const myLocationSchema = z
  .object({ ...point, label: optionalText(120) })
  .refine((v) => isInBangladesh(v), { ...msg("outsideBangladesh"), path: ["lat"] });

export type MyLocationInput = z.input<typeof myLocationSchema>;
