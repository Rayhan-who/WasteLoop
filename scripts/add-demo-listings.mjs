/**
 * Adds (or refreshes) demo listings in the marketplace, posted by the seeded
 * demo providers.
 *
 *   npm run demo:listings
 *
 * Each provider signs in with the demo password and inserts its listings
 * through the normal API, so Row Level Security applies exactly as for a
 * real user. Re-running is safe: a listing whose title already exists for
 * that provider gets a fresh availability window instead of a duplicate.
 * Use it before a demo, because listings drop out of the marketplace when
 * their pickup window ends.
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY from .env.local.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const DEMO_PASSWORD = "WasteLoop#2026";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
);

/** days → ISO timestamp from now */
const inDays = (d) => new Date(Date.now() + d * 86_400_000).toISOString();
const point = (lat, lng) => `SRID=4326;POINT(${lng} ${lat})`;

const LISTINGS = {
  "shapla@wasteloop.test": [
    {
      title: "Leftover dal and rice from lunch service",
      description: "Cooked today, kept covered in steel trays. Please bring your own containers.",
      waste_type: "edible_food", quantity_value: 18, quantity_unit: "kg", offer_type: "free", price_amount: null, days: 2,
      at: [23.75538, 90.37412], area: "Dhanmondi 27", address: "House 41, Road 27 (old), Dhanmondi, Dhaka 1209 — kitchen entrance at the back",
    },
    {
      title: "Used soybean oil, 25 litres",
      description: "Filtered frying oil in five 5-litre jerrycans. Good feedstock for biodiesel or biogas.",
      waste_type: "energy_feedstock", quantity_value: 25, quantity_unit: "litre", offer_type: "for_sale", price_amount: 1500, days: 10,
      at: [23.74655, 90.37201], area: "Dhanmondi 9/A", address: "Shop 3, Road 9/A, Dhanmondi, Dhaka 1209",
    },
    {
      title: "Onion and potato peels",
      description: "Sorted vegetable peels from this week's prep. No plastic mixed in.",
      waste_type: "organic_compostable", quantity_value: 30, quantity_unit: "kg", offer_type: "free", price_amount: null, days: 5,
      at: [23.75561, 90.3739], area: "Dhanmondi 27", address: "House 41, Road 27 (old), Dhanmondi, Dhaka 1209 — service lane",
    },
  ],
  "nirob@wasteloop.test": [
    {
      title: "Packaged bread close to best-before",
      description: "Sealed loaves and buns, best-before in 3 days. About 60 packs.",
      waste_type: "edible_food", quantity_value: 60, quantity_unit: "item", offer_type: "donation", price_amount: null, days: 3,
      at: [23.80694, 90.36871], area: "Mirpur 10", address: "Nirob Super Shop, Plot 12, Section 10, Mirpur, Dhaka 1216 — loading bay",
    },
    {
      title: "Overripe bananas and papaya",
      description: "Too ripe to sell but fine for compost or cattle feed.",
      waste_type: "organic_compostable", quantity_value: 45, quantity_unit: "kg", offer_type: "free", price_amount: null, days: 4,
      at: [23.8072, 90.3685], area: "Mirpur 10", address: "Nirob Super Shop, Plot 12, Section 10, Mirpur, Dhaka 1216 — back gate",
    },
    {
      title: "Clean PET bottles, sorted",
      description: "Rinsed water and soft-drink bottles, caps removed, in ten sacks.",
      waste_type: "plastic_recyclable", quantity_value: 10, quantity_unit: "bag", offer_type: "for_sale", price_amount: 500, days: 14,
      at: [23.7956, 90.3537], area: "Mirpur 1", address: "Nirob Super Shop (branch), Road 2, Section 1, Mirpur, Dhaka 1216",
    },
    {
      title: "Plastic stretch film from deliveries",
      description: "Used stretch wrap, clean and dry, bundled in sacks.",
      waste_type: "plastic_recyclable", quantity_value: 8, quantity_unit: "bag", offer_type: "for_sale", price_amount: 320, days: 14,
      at: [23.7954, 90.3539], area: "Mirpur 1", address: "Nirob Super Shop (branch), Road 2, Section 1, Mirpur, Dhaka 1216 — store room",
    },
  ],
  "utsob@wasteloop.test": [
    {
      title: "Boxed lunch meals from a cancelled seminar",
      description: "Polao, chicken roast and salad in sealed boxes. Kept refrigerated.",
      waste_type: "edible_food", quantity_value: 40, quantity_unit: "item", offer_type: "free", price_amount: null, days: 2,
      at: [23.7937, 90.4066], area: "Banani", address: "Banani Convention Hall, Road 11, Banani, Dhaka 1213 — service gate",
    },
    {
      title: "Kitchen food waste for biogas",
      description: "Mixed cooked food waste from three events, about 150 kg in sealed bins.",
      waste_type: "energy_feedstock", quantity_value: 150, quantity_unit: "kg", offer_type: "for_sale", price_amount: 900, days: 7,
      at: [23.7808, 90.4168], area: "Gulshan 1", address: "Utsob central kitchen, Road 35, Gulshan 1, Dhaka 1212 — bin store",
    },
    {
      title: "Banana leaves and coconut shells",
      description: "From a wedding reception. Clean organic waste, nothing else mixed in.",
      waste_type: "organic_compostable", quantity_value: 50, quantity_unit: "kg", offer_type: "free", price_amount: null, days: 6,
      at: [23.8193, 90.4526], area: "Bashundhara R/A", address: "ICCB Hall 4, Bashundhara R/A, Dhaka 1229 — vendor exit",
    },
    {
      title: "Unused disposable food containers",
      description: "Leftover stock of plastic containers and lids, still packed.",
      waste_type: "plastic_recyclable", quantity_value: 12, quantity_unit: "bag", offer_type: "free", price_amount: null, days: 9,
      at: [23.8687, 90.3955], area: "Uttara Sector 7", address: "Uttara Community Centre, Sector 7, Uttara, Dhaka 1230 — store",
    },
  ],
  "annadan@wasteloop.test": [
    {
      title: "Sealed rice sacks (25 kg each)",
      description: "Four sealed sacks of rice from a donation drive we cannot store. For another charity or kitchen.",
      waste_type: "edible_food", quantity_value: 4, quantity_unit: "bag", offer_type: "donation", price_amount: null, days: 10,
      at: [23.7662, 90.3589], area: "Mohammadpur", address: "Annadan Foundation kitchen, Block C, Mohammadpur, Dhaka 1207",
    },
    {
      title: "Used cooking oil from community kitchen",
      description: "About 15 litres of used oil, collected in cans.",
      waste_type: "energy_feedstock", quantity_value: 15, quantity_unit: "litre", offer_type: "free", price_amount: null, days: 10,
      at: [23.7665, 90.3592], area: "Mohammadpur", address: "Annadan Foundation kitchen, Block C, Mohammadpur, Dhaka 1207 — back door",
    },
  ],
  "mirpurhotel@wasteloop.test": [
    {
      title: "Flattened cardboard boxes from deliveries",
      description: "About 40 kg of dry, flattened boxes from this week's supplies. Tied in bundles, kept indoors.",
      waste_type: "paper_cardboard", quantity_value: 40, quantity_unit: "kg", offer_type: "free", price_amount: null, days: 4,
      at: [23.80694, 90.36863], area: "Mirpur 10", address: "Mirpur Hotel & Banquet, Plot 7, Road 2, Section 10, Mirpur, Dhaka 1216 — loading bay",
    },
    {
      title: "Empty glass soft-drink bottles",
      description: "120 empty glass bottles from banquet events, rinsed and packed in crates.",
      waste_type: "glass_metal", quantity_value: 120, quantity_unit: "item", offer_type: "free", price_amount: null, days: 5,
      at: [23.80694, 90.36863], area: "Mirpur 10", address: "Mirpur Hotel & Banquet, Plot 7, Road 2, Section 10, Mirpur, Dhaka 1216 — loading bay",
    },
  ],
};

let created = 0;
let refreshed = 0;
for (const [email, items] of Object.entries(LISTINGS)) {
  const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: session, error: loginError } = await sb.auth.signInWithPassword({ email, password: DEMO_PASSWORD });
  if (loginError) {
    console.error(`✖ ${email}: could not sign in (${loginError.message})`);
    continue;
  }
  const uid = session.user.id;

  for (const item of items) {
    const row = {
      title: item.title,
      description: item.description,
      waste_type: item.waste_type,
      quantity_value: item.quantity_value,
      quantity_unit: item.quantity_unit,
      offer_type: item.offer_type,
      price_amount: item.price_amount,
      available_from: new Date().toISOString(),
      available_until: inDays(item.days),
      pickup_point: point(...item.at),
      pickup_address_exact: item.address,
      pickup_area_label: item.area,
      status: "available",
    };
    const { data: existing } = await sb
      .from("listings")
      .select("id, status")
      .eq("provider_id", uid)
      .eq("title", item.title)
      .in("status", ["available", "expired", "paused", "draft"])
      .maybeSingle();

    const { error } = existing
      ? await sb.from("listings").update(row).eq("id", existing.id)
      : await sb.from("listings").insert({ ...row, provider_id: uid });
    if (error) {
      console.error(`✖ ${item.title}: ${error.message}`);
    } else if (existing) {
      refreshed++;
      console.log(`↻ refreshed  ${item.title}`);
    } else {
      created++;
      console.log(`✔ created    ${item.title}`);
    }
  }
  await sb.auth.signOut();
}

console.log(`\nDone: ${created} created, ${refreshed} refreshed.`);
