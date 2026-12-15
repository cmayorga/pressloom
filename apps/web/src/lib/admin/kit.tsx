import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { findRepoRoot } from "@pressloom/config";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";

/**
 * Social kit images: the story's photo with the headline lettered in the site's
 * newspaper style, for Instagram (feed and stories). JPEG, ready to upload.
 */
export const KIT_FORMATS = {
  square: { width: 1080, height: 1080, label: "Instagram cuadrada" },
  portrait: { width: 1080, height: 1350, label: "Instagram vertical" },
  story: { width: 1080, height: 1920, label: "Historia" },
} as const;
export type KitFormat = keyof typeof KIT_FORMATS;

export const isKitFormat = (v: string): v is KitFormat => v in KIT_FORMATS;

const INK = site.theme.ink;
const PAPER = site.theme.paper;
const SPOT = site.theme.spot;
const PINK = site.theme.accent;

let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 900 }[]> | undefined;

/** Anton (headlines) and Playfair Display 900 (masthead), from @fontsource (OFL). */
function loadFonts() {
  fonts ??= (async () => {
    const dir = join(findRepoRoot(), "apps", "web", "node_modules", "@fontsource");
    const [anton, playfair] = await Promise.all([
      readFile(join(dir, "anton", "files", "anton-latin-400-normal.woff")),
      readFile(join(dir, "playfair-display", "files", "playfair-display-latin-900-normal.woff")),
    ]);
    return [
      { name: "Anton", data: anton, weight: 400 as const },
      { name: "Playfair", data: playfair, weight: 900 as const },
    ];
  })();
  return fonts;
}

/** Headline size that fills the text box without overflowing (Anton is ~0.47em wide). */
export function headlineSize(text: string, box: { width: number; height: number }, max: number) {
  const chars = Math.max(text.length, 8);
  const fit = Math.sqrt((box.width * box.height) / (chars * 0.47 * 1.08));
  return Math.round(Math.min(max, fit * 0.92));
}

export interface KitInput {
  headline: string;
  section: string;
  /** Hero photo bytes (any format sharp reads), or null for a text-only card. */
  photo: Buffer | null;
}

export async function renderKitImage(format: KitFormat, input: KitInput): Promise<Buffer> {
  const { width, height } = KIT_FORMATS[format];
  const story = format === "story";
  const pad = 64;
  // Story: photo on top, headline below. Feed: masthead and headline on top, photo below.
  const photoH = input.photo ? Math.round(height * (story ? 0.46 : 0.5)) : 0;
  const mastheadH = 150;
  const footerH = story ? 150 : 0;
  const textBox = {
    width: width - pad * 2,
    height: height - photoH - mastheadH - footerH - (story ? 140 : 110),
  };
  const size = headlineSize(input.headline.toUpperCase(), textBox, story ? 150 : 120);

  const photo = input.photo
    ? `data:image/jpeg;base64,${(
        await sharp(input.photo)
          .resize(width, photoH, { fit: "cover", position: "attention" })
          .jpeg({ quality: 88 })
          .toBuffer()
      ).toString("base64")}`
    : null;

  const masthead = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        height: mastheadH,
        justifyContent: "center",
        borderBottom: `4px solid ${INK}`,
        margin: `0 ${pad}px`,
      }}
    >
      <div style={{ display: "flex", fontFamily: "Playfair", fontSize: 92, lineHeight: 1 }}>
        {site.wordmark.map((p, i) => (
          <span key={i} style={{ color: p.accent ? PINK : INK }}>
            {p.text}
          </span>
        ))}
      </div>
    </div>
  );

  const photoBlock = photo ? (
    <div style={{ display: "flex", position: "relative", width, height: photoH }}>
      <img src={photo} width={width} height={photoH} alt="" style={{ objectFit: "cover" }} />
      <div
        style={{
          position: "absolute",
          right: 24,
          bottom: 20,
          display: "flex",
          padding: "6px 12px",
          background: "rgba(0,0,0,0.65)",
          color: "#fff",
          fontFamily: "Anton",
          fontSize: 22,
          letterSpacing: 2,
        }}
      >
        IMAGEN GENERADA CON IA
      </div>
    </div>
  ) : null;

  const text = (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        flexGrow: 1,
        justifyContent: "center",
        padding: `24px ${pad}px`,
      }}
    >
      <div
        style={{
          display: "flex",
          fontFamily: "Anton",
          fontSize: 34,
          letterSpacing: 4,
          color: SPOT,
          marginBottom: 14,
        }}
      >
        {input.section.toUpperCase()}
      </div>
      <div
        style={{
          display: "flex",
          fontFamily: "Anton",
          fontSize: size,
          lineHeight: 1.1,
          color: INK,
        }}
      >
        {input.headline.toUpperCase()}
      </div>
    </div>
  );

  const footer = story ? (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        height: footerH,
        background: INK,
        color: PAPER,
        fontFamily: "Anton",
        fontSize: 44,
        letterSpacing: 3,
        borderTop: `8px solid ${PINK}`,
      }}
    >
      {site.copy[DEFAULT_LANGUAGE]?.kitFooter ?? site.name}
    </div>
  ) : null;

  const image = new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width,
        height,
        background: PAPER,
      }}
    >
      {masthead}
      {story ? photoBlock : null}
      {text}
      {story ? null : photoBlock}
      {footer}
    </div>,
    { width, height, fonts: await loadFonts() },
  );
  const png = Buffer.from(await image.arrayBuffer());
  return sharp(png).jpeg({ quality: 88, mozjpeg: true }).toBuffer();
}
