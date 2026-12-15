import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { testImage } from "./fixtures.ts";
import { processImage } from "./image.ts";

describe("processImage", () => {
  it("builds resize-only WebP variants and hashes the original", async () => {
    const img = await processImage(await testImage(2000, 1200));
    expect(img.original.ext).toBe("jpg");
    expect(img.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(img.variants.map((v) => v.width)).toEqual([1600, 960, 480]);
    const meta = await sharp(img.variants[0]!.body).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 1600, height: 960 }); // no crop
  });

  it("never enlarges small images and rejects non-images and tiny ones", async () => {
    const img = await processImage(await testImage(800, 500));
    expect(img.variants.map((v) => v.width)).toEqual([800, 480]);
    await expect(processImage(Buffer.from("<svg onload=alert(1)>"))).rejects.toThrow(
      /not a readable/,
    );
    await expect(processImage(await testImage(100, 100))).rejects.toThrow(/too small/);
  });
});
