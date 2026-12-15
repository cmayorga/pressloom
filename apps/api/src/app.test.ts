import { describe, expect, it } from "vitest";
import { envSchema } from "@pressloom/config";
import { createApp } from "./app.ts";

const env = envSchema.parse({ APP_BASE_URL: "http://localhost:3000" });

describe("api app (no services)", () => {
  it("reports DEGRADED with NOT_CONFIGURED checks when nothing is wired", async () => {
    const res = await createApp({ env }).request("/health");
    expect(res.status).toBe(503);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      status: "DEGRADED",
      checks: { database: "NOT_CONFIGURED", redis: "NOT_CONFIGURED" },
    });
    expect(JSON.stringify(body)).not.toMatch(/key|secret|password/i);
  });

  it("answers 503 on auth routes when auth is not configured", async () => {
    const res = await createApp({ env }).request("/api/auth/get-session");
    expect(res.status).toBe(503);
  });

  it("only allows the configured origin in CORS", async () => {
    const res = await createApp({ env }).request("/api/auth/get-session", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
    });
    expect(res.headers.get("access-control-allow-origin")).not.toBe("https://evil.example");
  });
});
