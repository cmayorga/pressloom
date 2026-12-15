import { createHash } from "node:crypto";
import sharp, { type Metadata } from "sharp";
import { IMAGE_ARTIST, IMAGE_DESCRIPTION } from "./watermark.ts";

/** Widths of the stored variants; the largest one produced is served by default. */
export const VARIANT_WIDTHS = [1600, 960, 480] as const;

export class ImageProcessingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageProcessingError";
  }
}

export interface ProcessedImage {
  sha256: string;
  original: { body: Buffer; ext: "jpg" | "png" | "webp"; mimeType: string };
  width: number;
  height: number;
  variants: { width: number; body: Buffer }[];
}

const FORMATS = {
  jpeg: { ext: "jpg", mimeType: "image/jpeg" },
  png: { ext: "png", mimeType: "image/png" },
  webp: { ext: "webp", mimeType: "image/webp" },
} as const;

/**
 * Decodes the original (a generated image) and builds WebP variants. Variants only resize,
 * never crop. Source metadata (EXIF) is replaced by the satire / AI notice.
 */
export async function processImage(body: Buffer): Promise<ProcessedImage> {
  let meta: Metadata;
  try {
    meta = await sharp(body).metadata();
  } catch {
    throw new ImageProcessingError("file is not a readable image");
  }
  const format =
    meta.format && meta.format in FORMATS ? FORMATS[meta.format as keyof typeof FORMATS] : null;
  if (!format || !meta.width || !meta.height) {
    throw new ImageProcessingError(`unsupported image format ${meta.format ?? "unknown"}`);
  }
  if (meta.width < 320 || meta.height < 200) {
    throw new ImageProcessingError(`image too small (${meta.width}x${meta.height})`);
  }
  // Largest variant: the original width up to 1600 px (an 808 px original gets an 808 px
  // variant, not just 480), then every smaller standard width.
  const fullWidth = meta.width;
  const largest = Math.min(fullWidth, VARIANT_WIDTHS[0]);
  const widths = [largest, ...VARIANT_WIDTHS.filter((w) => w < largest)];
  const variants = await Promise.all(
    widths.map(async (width) => ({
      width,
      body: await sharp(body)
        .rotate()
        .resize({ width, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        // Camera metadata is dropped; only the satire / AI-generated notice is written.
        .withExif({ IFD0: { ImageDescription: IMAGE_DESCRIPTION, Artist: IMAGE_ARTIST } })
        .toBuffer(),
    })),
  );
  return {
    sha256: createHash("sha256").update(body).digest("hex"),
    original: { body, ext: format.ext, mimeType: format.mimeType },
    width: meta.width,
    height: meta.height,
    variants,
  };
}
