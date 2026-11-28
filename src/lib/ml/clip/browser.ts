"use client";

import { CLIP_MODEL, CLIP_VISION_DTYPE } from "./prompts";
import { decodeLabels, scoreImage, type ClipResult, type DecodedLabels, type LabelFile } from "./score";

/**
 * Free, on-device photo → waste category (FR-3.6).
 *
 * Runs the MobileCLIP image model in the user's browser with
 * transformers.js (WebAssembly, or WebGPU where available). Nothing is sent
 * anywhere: the photo never leaves the device and there is no API cost.
 * The model (one download, then cached by the browser) comes from the
 * Hugging Face CDN; the text side is precomputed in
 * public/ml/waste-labels.json (npm run ml:labels).
 *
 * Everything is loaded lazily on the first photo, so pages that never
 * analyse a photo download nothing.
 */
type Vision = {
  run: (blob: Blob) => Promise<Float32Array>;
};

let loading: Promise<{ vision: Vision; labels: DecodedLabels }> | null = null;

/** WebGPU only if the browser exposes it AND a GPU adapter is actually available. */
async function hasWebGpu(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    return Boolean(gpu && (await gpu.requestAdapter()));
  } catch {
    return false;
  }
}

async function load(): Promise<{ vision: Vision; labels: DecodedLabels }> {
  const [{ AutoProcessor, CLIPVisionModelWithProjection, RawImage, env }, labelFile] = await Promise.all([
    import("@huggingface/transformers"),
    fetch("/ml/waste-labels.json").then((r) => {
      if (!r.ok) throw new Error(`labels ${r.status}`);
      return r.json() as Promise<LabelFile>;
    }),
  ]);
  // Models come from the Hugging Face hub and are cached in the browser (Cache Storage).
  env.allowLocalModels = false;
  env.useBrowserCache = true;

  const device = (await hasWebGpu()) ? "webgpu" : "wasm";
  const [processor, model] = await Promise.all([
    AutoProcessor.from_pretrained(CLIP_MODEL),
    CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: CLIP_VISION_DTYPE, device }).catch(() =>
      // WebGPU can fail on some phones and drivers; WebAssembly always works.
      CLIPVisionModelWithProjection.from_pretrained(CLIP_MODEL, { dtype: CLIP_VISION_DTYPE, device: "wasm" }),
    ),
  ]);
  return {
    labels: decodeLabels(labelFile),
    vision: {
      run: async (blob) => {
        const image = await RawImage.fromBlob(blob);
        const { image_embeds } = await model(await processor(image));
        return image_embeds.data as Float32Array;
      },
    },
  };
}

/** Start downloading the model early (e.g. when the photo picker opens). Safe to call repeatedly. */
export function warmUpPhotoClassifier(): void {
  loading ??= load();
  loading.catch(() => {
    loading = null;
  });
}

/** Classify one photo on the device. Returns null if the model cannot load or run here. */
export async function classifyPhotoOnDevice(blob: Blob): Promise<ClipResult | null> {
  try {
    loading ??= load();
    const { vision, labels } = await loading;
    return scoreImage(await vision.run(blob), labels);
  } catch (error) {
    loading = null;
    console.error("photo classifier", error instanceof Error ? error.message : error);
    return null;
  }
}
