import { randomUUID } from "node:crypto";
import { processImage, type ProcessedImage } from "./image.ts";
import { mediaKey, type MediaStorage } from "./storage.ts";
import { applyWatermark, type WatermarkOptions } from "./watermark.ts";

export interface StoredImage {
  assetId: string;
  /** Served to readers: the largest WebP variant. */
  storageKey: string;
  storedKeys: string[];
  sha256: string;
  width: number;
  height: number;
  mimeType: string;
}

/**
 * Watermarks a generated image, builds its variants and stores them all. Only the
 * watermarked image is ever stored: there is no clean copy to leak. If a write fails, the
 * objects already written are removed.
 */
export async function storeGeneratedImage(
  storage: MediaStorage,
  bytes: Buffer,
  opts: WatermarkOptions & { assetId?: string } = {},
): Promise<StoredImage> {
  const assetId = opts.assetId ?? randomUUID();
  const processed: ProcessedImage = await processImage(await applyWatermark(bytes, opts));
  const version = processed.sha256.slice(0, 12);
  const writes: { key: string; body: Buffer; type: string }[] = [
    {
      key: mediaKey(assetId, version, `original.${processed.original.ext}`),
      body: processed.original.body,
      type: processed.original.mimeType,
    },
    ...processed.variants.map((v) => ({
      key: mediaKey(assetId, version, `w${v.width}.webp`),
      body: v.body,
      type: "image/webp",
    })),
  ];
  const done: string[] = [];
  try {
    for (const w of writes) {
      await storage.put(w.key, w.body, w.type);
      done.push(w.key);
    }
  } catch (e) {
    await Promise.allSettled(done.map((k) => storage.delete(k)));
    throw e;
  }
  return {
    assetId,
    storageKey: writes[1]!.key,
    storedKeys: done,
    sha256: processed.sha256,
    width: processed.variants[0]!.width,
    height: Math.round((processed.height * processed.variants[0]!.width) / processed.width),
    mimeType: "image/webp",
  };
}
