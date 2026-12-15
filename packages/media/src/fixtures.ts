import sharp from "sharp";

/** Solid-colour JPEG used by the image tests. */
export const testImage = (width = 2000, height = 1200) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 40, b: 90 } } })
    .jpeg()
    .toBuffer();
