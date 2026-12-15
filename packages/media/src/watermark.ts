import sharp from "sharp";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";

const ACCENT = site.theme.accent;

export interface WatermarkOptions {
  /** Small line under the brand. Every image says it is satire and machine-made. */
  notice?: string;
}

/** AI-generated images are labelled (EU AI Act, art. 50). The content disclaimer lives in the site footer. */
export const DEFAULT_NOTICE = site.copy[DEFAULT_LANGUAGE]?.aiImageLabel ?? "AI-GENERATED IMAGE";

/** Text written into the EXIF ImageDescription of every stored image. */
export const IMAGE_DESCRIPTION = site.images.description;

/** EXIF Artist of every stored image. */
export const IMAGE_ARTIST = site.name;

export const escapeXml = (s: string): string =>
  s.replace(
    /[<>&'"]/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!,
  );

/** The site's wordmark as SVG tspans: plain parts in `base`, accent parts in the accent colour. */
export const wordmarkTspans = (base: string): string =>
  site.wordmark
    .map((p) => `<tspan fill="${p.accent ? ACCENT : base}">${escapeXml(p.text)}</tspan>`)
    .join("");

/**
 * Burns the brand and the satire notice into the bottom-right corner of an image, on a
 * dark translucent plate so it reads on any photo. Sized from the image width so it looks
 * the same on the hero, the Open Graph card and an Instagram square. Returns a JPEG.
 */
export async function applyWatermark(body: Buffer, opts: WatermarkOptions = {}): Promise<Buffer> {
  const img = sharp(body).rotate();
  const meta = await img.metadata();
  const width = meta.autoOrient?.width ?? meta.width;
  const height = meta.autoOrient?.height ?? meta.height;
  if (!width || !height) throw new Error("image has no size");

  const notice = escapeXml((opts.notice ?? DEFAULT_NOTICE).toUpperCase());
  const unit = Math.max(Math.min(width, height * 1.6), 480) / 100; // ~1% of a landscape width
  const brandSize = Math.round(unit * 3.6);
  const noticeSize = Math.round(unit * 1.25);
  const padX = Math.round(unit * 1.4);
  const padY = Math.round(unit * 1.0);
  // Width estimates for a bold serif / sans; the plate is generous rather than exact.
  const brandW = brandSize * 4.5;
  const noticeW = notice.length * noticeSize * 0.66;
  const plateW = Math.round(Math.max(brandW, noticeW) + padX * 2);
  const plateH = Math.round(brandSize + noticeSize + padY * 2.6);
  const margin = Math.round(unit * 1.6);
  const x = width - plateW - margin;
  const y = height - plateH - margin;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <rect x="${x}" y="${y}" width="${plateW}" height="${plateH}" rx="${Math.round(unit * 0.6)}"
        fill="#000" fill-opacity="0.62"/>
  <text x="${x + plateW / 2}" y="${y + padY + brandSize * 0.84}" text-anchor="middle"
        font-family="Georgia, 'DejaVu Serif', 'Times New Roman', serif" font-weight="700"
        font-size="${brandSize}" letter-spacing="${(unit * 0.08).toFixed(2)}">
    ${wordmarkTspans("#fff")}
  </text>
  <text x="${x + plateW / 2}" y="${y + plateH - padY * 1.1}" text-anchor="middle"
        font-family="'Helvetica Neue', Arial, 'DejaVu Sans', sans-serif" font-weight="700"
        font-size="${noticeSize}" letter-spacing="${(unit * 0.12).toFixed(2)}" fill="#fff">${notice}</text>
</svg>`;

  return img
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .jpeg({ quality: 88, mozjpeg: true })
    .withExif({ IFD0: { ImageDescription: IMAGE_DESCRIPTION, Artist: IMAGE_ARTIST } })
    .toBuffer();
}
