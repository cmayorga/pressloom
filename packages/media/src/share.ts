import sharp from "sharp";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";
import { DEFAULT_NOTICE, escapeXml, wordmarkTspans } from "./watermark.ts";

/** Facebook / X / WhatsApp preview size (1.91:1). */
export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;

const INK = site.theme.ink;
const PAPER = site.theme.paper;
const ACCENT = site.theme.accent;
const CARD_LABEL = site.copy[DEFAULT_LANGUAGE]?.shareCardLabel ?? site.name;
const BAND = 78;

const SERIF = "Georgia, 'DejaVu Serif', 'Times New Roman', serif";
const SANS = "'Helvetica Neue', Arial, 'DejaVu Sans', sans-serif";

/** Bottom band: brand on the left, the AI label (photos only) on the right. */
function bandSvg(notice: string): string {
  const y = SHARE_HEIGHT - BAND;
  return `<rect x="0" y="${y}" width="${SHARE_WIDTH}" height="${BAND}" fill="${INK}"/>
  <rect x="0" y="${y}" width="${SHARE_WIDTH}" height="6" fill="${ACCENT}"/>
  <text x="36" y="${y + 56}" font-family="${SERIF}" font-weight="700" font-size="44" letter-spacing="2">
    ${wordmarkTspans("#fff")}
  </text>
  <text x="${SHARE_WIDTH - 36}" y="${y + 50}" text-anchor="end" font-family="${SANS}"
        font-weight="700" font-size="21" letter-spacing="2.5" fill="#fff">${notice}</text>`;
}

/** Splits a short label into lines of at most `max` characters. */
function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && (line + " " + word).length > max) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

export interface ShareImageOptions {
  /** Section name, shown when there is no photo. */
  label?: string;
  /** Overrides the notice in the band. */
  notice?: string;
}

/**
 * The image people see when a story is shared: the hero photo cropped to 1200×630 with a
 * brand band with the AI label (the crop can cut the photo's own
 * watermark, so the band repeats it). Without a photo, a typographic newspaper card.
 * Returns a JPEG (every platform reads it; WebP previews are not universal).
 */
export async function renderShareImage(
  hero: Buffer | null,
  opts: ShareImageOptions = {},
): Promise<Buffer> {
  // Only a photo carries the AI label; a typographic card has nothing machine-made.
  const notice = escapeXml((opts.notice ?? (hero ? DEFAULT_NOTICE : "")).toUpperCase());
  if (hero) {
    const photo = await sharp(hero)
      .rotate()
      .resize(SHARE_WIDTH, SHARE_HEIGHT - BAND + 40, { fit: "cover", position: "attention" })
      .toBuffer();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_WIDTH}" height="${SHARE_HEIGHT}">${bandSvg(notice)}</svg>`;
    return sharp({
      create: { width: SHARE_WIDTH, height: SHARE_HEIGHT, channels: 3, background: INK },
    })
      .composite([
        { input: photo, top: 0, left: 0 },
        { input: Buffer.from(svg), top: 0, left: 0 },
      ])
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer();
  }

  const label = wrap(escapeXml((opts.label ?? CARD_LABEL).toUpperCase()), 16);
  const size = label.length > 2 ? 92 : 116;
  const top = (SHARE_HEIGHT - BAND) / 2 - ((label.length - 1) * size) / 2 + size * 0.36;
  const lines = label
    .map(
      (l, i) =>
        `<text x="${SHARE_WIDTH / 2}" y="${top + i * size}" text-anchor="middle" font-family="${SANS}" font-weight="900" font-size="${size}" fill="${INK}">${l}</text>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_WIDTH}" height="${SHARE_HEIGHT}">
  <rect width="100%" height="100%" fill="${PAPER}"/>
  <rect x="36" y="36" width="${SHARE_WIDTH - 72}" height="4" fill="${INK}"/>
  <rect x="36" y="46" width="${SHARE_WIDTH - 72}" height="1.5" fill="${INK}"/>
  <text x="${SHARE_WIDTH / 2}" y="98" text-anchor="middle" font-family="${SANS}" font-weight="700"
        font-size="22" letter-spacing="6" fill="${site.theme.spot}">${escapeXml(CARD_LABEL.toUpperCase())}</text>
  ${lines}
  ${bandSvg(notice)}
</svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}
