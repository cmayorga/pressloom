import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { renderShareImage, SHARE_HEIGHT, SHARE_WIDTH } from "./share.ts";

const photo = () =>
  sharp({ create: { width: 1280, height: 720, channels: 3, background: "#888" } })
    .webp()
    .toBuffer();

describe("renderShareImage", () => {
  it("crops a hero photo to a 1200×630 JPEG with the dark brand band", async () => {
    const out = await renderShareImage(await photo());
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", SHARE_WIDTH, SHARE_HEIGHT]);
    const { data } = await sharp(out)
      .extract({ left: 600, top: SHARE_HEIGHT - 10, width: 10, height: 5 })
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(Math.max(...data)).toBeLessThan(60); // band, not the grey photo
  });

  it("draws a typographic card without a photo", async () => {
    const out = await renderShareImage(null, { label: "Mascotas <delincuentes>" });
    const meta = await sharp(out).metadata();
    expect([meta.width, meta.height]).toEqual([SHARE_WIDTH, SHARE_HEIGHT]);
  });
});
