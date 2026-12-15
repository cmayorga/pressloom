import { describe, expect, it } from "vitest";
import { envSchema } from "./env.ts";

describe("ad settings", () => {
  it("accepts a real AdSense publisher id and rejects anything else", () => {
    const ok = envSchema.safeParse({ ADSENSE_CLIENT: "ca-pub-1234567890123456" });
    expect(ok.success && ok.data.ADSENSE_CLIENT).toBe("ca-pub-1234567890123456");
    expect(envSchema.safeParse({ ADSENSE_CLIENT: "pub-123" }).success).toBe(false);
    expect(envSchema.safeParse({ ADS_MODE: "adsense" }).success).toBe(true);
  });
});
