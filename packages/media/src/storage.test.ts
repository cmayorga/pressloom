import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { envSchema } from "@pressloom/config";
import {
  assertKey,
  LocalStorage,
  mediaKey,
  publicMediaBaseUrl,
  storageFromEnv,
} from "./storage.ts";

const id = "6f1c2a4e-1b2c-4d3e-8f90-123456789abc";

describe("media storage", () => {
  it("only accepts keys under media/{assetId}/", () => {
    expect(mediaKey(id, "abc123", "w480.webp")).toBe(`media/${id}/abc123/w480.webp`);
    expect(() => assertKey(`media/${id}/../../etc/passwd`)).toThrow();
    expect(() => assertKey("secrets.txt")).toThrow();
  });

  it("local storage writes inside its root", async () => {
    const dir = await mkdtemp(join(tmpdir(), "pressloom-media-"));
    const s = new LocalStorage(dir);
    await s.put(mediaKey(id, "v1", "a.json"), Buffer.from("{}"));
    expect(await readFile(join(dir, "media", id, "v1", "a.json"), "utf8")).toBe("{}");
  });

  it("R2 is NOT_CONFIGURED without credentials; local works anywhere (one server)", () => {
    expect(storageFromEnv(envSchema.parse({})).status).toBe("NOT_CONFIGURED");
    expect(storageFromEnv(envSchema.parse({ MEDIA_STORAGE: "local" })).status).toBe("CONFIGURED");
    expect(
      storageFromEnv(envSchema.parse({ MEDIA_STORAGE: "local", APP_ENV: "production" })).status,
    ).toBe("CONFIGURED");
    expect(publicMediaBaseUrl(envSchema.parse({ MEDIA_STORAGE: "local" }))).toBe("/media");
    expect(publicMediaBaseUrl(envSchema.parse({ R2_PUBLIC_BASE_URL: "https://cdn.example" }))).toBe(
      "https://cdn.example",
    );
  });
});
