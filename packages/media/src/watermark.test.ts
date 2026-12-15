import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { testImage } from "./fixtures.ts";
import { storeGeneratedImage } from "./pipeline.ts";
import { LocalStorage, type MediaStorage } from "./storage.ts";
import { applyWatermark, IMAGE_DESCRIPTION } from "./watermark.ts";

/** Mean brightness of the bottom-right corner, where the plate goes. */
async function cornerMean(body: Buffer): Promise<number> {
  const { width = 0, height = 0 } = await sharp(body).metadata();
  const w = Math.round(width * 0.15);
  const h = Math.round(height * 0.08);
  // stats() ignores extract(), so the pixels are averaged by hand.
  const raw = await sharp(body)
    .extract({
      left: width - w - Math.round(width * 0.03),
      top: height - h - Math.round(height * 0.04),
      width: w,
      height: h,
    })
    .removeAlpha()
    .raw()
    .toBuffer();
  return raw.reduce((a, v) => a + v, 0) / raw.length;
}

describe("applyWatermark", () => {
  it("keeps the size, darkens the corner plate and writes the AI notice", async () => {
    const white = await sharp({
      create: { width: 1280, height: 720, channels: 3, background: "#fff" },
    })
      .jpeg()
      .toBuffer();
    const out = await applyWatermark(white);
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 1280, height: 720 });
    expect(await cornerMean(out)).toBeLessThan(200);
    expect(meta.exif?.toString("latin1")).toContain(IMAGE_DESCRIPTION);
  });

  it("works on square and portrait images", async () => {
    for (const [w, h] of [
      [1024, 1024],
      [720, 1280],
    ] as const) {
      const meta = await sharp(await applyWatermark(await testImage(w, h))).metadata();
      expect([meta.width, meta.height]).toEqual([w, h]);
    }
  });
});

describe("storeGeneratedImage", () => {
  it("stores only watermarked objects under the asset id, largest variant served", async () => {
    const storage = new LocalStorage(await mkdtemp(join(tmpdir(), "pressloom-media-")));
    const stored = await storeGeneratedImage(storage, await testImage(1280, 720), {
      assetId: "00000000-0000-4000-8000-000000000001",
    });
    expect(stored.storageKey).toMatch(
      /^media\/0{8}-0{4}-4000-8000-0{11}1\/[0-9a-f]{12}\/w1280\.webp$/,
    );
    expect(stored.storedKeys).toHaveLength(4); // original + 1280, 960, 480
    expect(stored).toMatchObject({ width: 1280, height: 720, mimeType: "image/webp" });
    const served = await sharp(await storage.read(stored.storageKey)).metadata();
    expect(served.exif?.toString("latin1")).toContain(IMAGE_DESCRIPTION);
    const dir = join(storage.root, "media", stored.assetId);
    expect((await readdir(dir)).length).toBe(1);
  });

  it("removes what it wrote when a write fails", async () => {
    const written: string[] = [];
    const deleted: string[] = [];
    const flaky: MediaStorage = {
      kind: "local",
      put: async (key) => {
        if (written.length === 2) throw new Error("disk full");
        written.push(key);
      },
      delete: async (key) => {
        deleted.push(key);
      },
    };
    await expect(storeGeneratedImage(flaky, await testImage(1280, 720))).rejects.toThrow(
      "disk full",
    );
    expect(deleted.sort()).toEqual(written.sort());
  });
});
