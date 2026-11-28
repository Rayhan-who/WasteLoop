import type { WasteType } from "@/lib/domain";

/**
 * Text descriptions the free in-browser photo classifier (FR-3.6) compares a
 * photo against. CLIP-style models score how well an image matches a
 * sentence, so each stream gets several concrete sentences, including what
 * Bangladeshi providers actually post. The closest sentence also gives the
 * user-facing "what we see" text, in both languages.
 *
 * After editing this list, run `npm run ml:labels` to rebuild
 * public/ml/waste-labels.json, then `npm run eval:vision` to re-check accuracy.
 */
export type PromptCategory = WasteType | "not_supported";

export type LabelPrompt = { category: PromptCategory; text: string; en: string; bn: string };

const p = (category: PromptCategory, text: string, en: string, bn: string): LabelPrompt => ({ category, text, en, bn });

export const LABEL_PROMPTS: LabelPrompt[] = [
  p("edible_food", "a photo of cooked rice in a large pot", "cooked rice", "রান্না করা ভাত"),
  p("edible_food", "a photo of curry and dal in serving containers", "curry and dal", "তরকারি ও ডাল"),
  p("edible_food", "a photo of trays of cooked restaurant food", "cooked restaurant food", "রেস্তোরাঁর রান্না করা খাবার"),
  p("edible_food", "a photo of bread, buns and bakery items", "bread and bakery items", "রুটি ও বেকারির খাবার"),
  p("edible_food", "a photo of fresh fruit", "fresh fruit", "তাজা ফল"),
  p("edible_food", "a photo of fresh vegetables", "fresh vegetables", "তাজা সবজি"),
  p("edible_food", "a photo of packaged food and snacks", "packaged food", "প্যাকেট করা খাবার"),
  p("edible_food", "a photo of sweets and desserts", "sweets", "মিষ্টি"),

  p("organic_compostable", "a photo of vegetable peels and scraps", "vegetable peels", "সবজির খোসা"),
  p("organic_compostable", "a photo of fruit peels and banana skins", "fruit peels", "ফলের খোসা"),
  p("organic_compostable", "a photo of rotten, spoiled food", "spoiled food", "নষ্ট খাবার"),
  p("organic_compostable", "a photo of kitchen food waste in a bin", "kitchen food waste", "রান্নাঘরের খাদ্য বর্জ্য"),
  p("organic_compostable", "a photo of fallen leaves and garden waste", "leaves and garden waste", "পাতা ও বাগানের বর্জ্য"),
  p("organic_compostable", "a photo of used tea leaves and eggshells", "tea leaves and eggshells", "চা-পাতা ও ডিমের খোসা"),
  p("organic_compostable", "a photo of crop residue and straw", "crop residue and straw", "ফসলের অবশিষ্টাংশ ও খড়"),

  p("plastic_recyclable", "a photo of empty plastic bottles", "plastic bottles", "প্লাস্টিকের বোতল"),
  p("plastic_recyclable", "a photo of a plastic bottle", "a plastic bottle", "একটি প্লাস্টিকের বোতল"),
  p("plastic_recyclable", "a photo of plastic food containers", "plastic containers", "প্লাস্টিকের পাত্র"),
  p("plastic_recyclable", "a photo of plastic bags and wrappers", "plastic bags and wrappers", "প্লাস্টিকের ব্যাগ ও মোড়ক"),
  p("plastic_recyclable", "a photo of plastic cups and packaging", "plastic packaging", "প্লাস্টিকের প্যাকেজিং"),
  p("plastic_recyclable", "a photo of a crushed plastic water bottle", "a crushed plastic bottle", "চ্যাপ্টা প্লাস্টিকের বোতল"),
  p("plastic_recyclable", "a photo of a plastic shampoo or detergent bottle", "a plastic detergent bottle", "প্লাস্টিকের শ্যাম্পু বা ডিটারজেন্টের বোতল"),
  p("plastic_recyclable", "a photo of a plastic tub with a lid", "a plastic tub", "ঢাকনাসহ প্লাস্টিকের কৌটা"),
  p("plastic_recyclable", "a photo of a clear plastic bottle with a plastic cap", "a clear plastic bottle", "প্লাস্টিকের ঢাকনাসহ স্বচ্ছ প্লাস্টিকের বোতল"),
  p("plastic_recyclable", "a photo of a plastic spray bottle", "a plastic spray bottle", "প্লাস্টিকের স্প্রে বোতল"),

  p("paper_cardboard", "a photo of cardboard boxes", "cardboard boxes", "কার্ডবোর্ডের বাক্স"),
  p("paper_cardboard", "a photo of a piece of brown cardboard", "cardboard", "কার্ডবোর্ড"),
  p("paper_cardboard", "a photo of old newspapers", "newspapers", "খবরের কাগজ"),
  p("paper_cardboard", "a photo of sheets of paper", "paper", "কাগজ"),
  p("paper_cardboard", "a photo of crumpled paper", "crumpled paper", "দলা পাকানো কাগজ"),
  p("paper_cardboard", "a photo of paper egg trays", "paper egg trays", "কাগজের ডিমের ট্রে"),
  p("paper_cardboard", "a photo of a printed paper document", "printed paper", "ছাপানো কাগজ"),
  p("paper_cardboard", "a photo of an old magazine", "magazines", "পুরনো ম্যাগাজিন"),
  p("paper_cardboard", "a photo of a paper envelope", "envelopes", "খাম"),
  p("paper_cardboard", "a photo of a paper bag", "paper bags", "কাগজের ব্যাগ"),

  p("glass_metal", "a photo of glass bottles", "glass bottles", "কাচের বোতল"),
  p("glass_metal", "a photo of a clear glass bottle", "a clear glass bottle", "স্বচ্ছ কাচের বোতল"),
  p("glass_metal", "a photo of a green or brown glass bottle", "a coloured glass bottle", "সবুজ বা বাদামি কাচের বোতল"),
  p("glass_metal", "a photo of a glass jar with a metal lid", "a glass jar", "ধাতব ঢাকনাসহ কাচের বয়াম"),
  p("glass_metal", "a photo of broken glass", "broken glass", "ভাঙা কাচ"),
  p("glass_metal", "a photo of a glass jar", "a glass jar", "কাচের বয়াম"),
  p("glass_metal", "a photo of aluminium drink cans", "aluminium cans", "অ্যালুমিনিয়ামের ক্যান"),
  p("glass_metal", "a photo of a metal tin can", "tin cans", "টিনের কৌটা"),
  p("glass_metal", "a photo of scrap metal", "scrap metal", "ধাতব স্ক্র্যাপ"),
  p("glass_metal", "a photo of a crushed metal can", "a crushed can", "চ্যাপ্টা ধাতব ক্যান"),
  p("glass_metal", "a photo of aluminium foil trays", "foil trays", "ফয়েলের ট্রে"),

  p("energy_feedstock", "a photo of used cooking oil in containers", "used cooking oil", "ব্যবহৃত রান্নার তেল"),
  p("energy_feedstock", "a photo of sawdust and wood chips", "sawdust and wood chips", "করাতের গুঁড়া ও কাঠের টুকরো"),
  p("energy_feedstock", "a photo of rice husk", "rice husk", "ধানের তুষ"),
  p("energy_feedstock", "a photo of firewood and wood offcuts", "wood offcuts", "কাঠের টুকরো"),

  p("not_supported", "a photo of old phones and electronic waste", "electronic waste", "ইলেকট্রনিক বর্জ্য"),
  p("not_supported", "a photo of batteries", "batteries", "ব্যাটারি"),
  p("not_supported", "a photo of medicine packs and syringes", "medicine or medical waste", "ওষুধ বা চিকিৎসা বর্জ্য"),
  p("not_supported", "a photo of construction rubble and broken bricks", "construction rubble", "ইট-পাথরের নির্মাণ বর্জ্য"),
  p("not_supported", "a photo of old clothes", "old clothes", "পুরনো কাপড়"),
  p("not_supported", "a photo of a person", "a person", "একজন মানুষ"),
  p("not_supported", "a photo of a room or a street", "a room or a street", "ঘর বা রাস্তা"),
];

/** The Hugging Face model both the label builder and the browser use. Must match. */
export const CLIP_MODEL = "Xenova/mobileclip_s0";
/**
 * Precision of each half. The text half only runs on the build machine
 * (npm run ml:labels), so it uses full precision. The image half runs on the
 * user's phone. Measured on TrashNet with npm run eval:vision (250 photos):
 *   q8   (12 MB)  2%  — the int8 export is broken for MobileCLIP
 *   fp32 (46 MB) 69%
 *   bnb4 (37 MB) 71%
 *   q4   (37 MB) 72%, and the fastest on CPU / WebAssembly → used
 */
export const CLIP_TEXT_DTYPE = "fp32" as const;
export const CLIP_VISION_DTYPE = "q4" as const;
