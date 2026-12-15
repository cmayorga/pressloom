import { describe, expect, it } from "vitest";
import { envSchema } from "./env.ts";
import { integrationStatus, requireIntegration, NotConfiguredError } from "./integrations.ts";

describe("envSchema", () => {
  it("treats empty strings as unset and applies defaults", () => {
    const env = envSchema.parse({ NEBIUS_API_KEY: "", R2_BUCKET: "  " });
    expect(env.NEBIUS_API_KEY).toBeUndefined();
    expect(env.R2_BUCKET).toBeUndefined();
    expect(env.NEBIUS_BASE_URL).toBe("https://api.tokenfactory.nebius.com/v1");
    expect(env.LANGSMITH_TRACING).toBe(false);
  });

  it("schedules the daily generation and rejects bad values", () => {
    const env = envSchema.parse({ DAILY_BUDGET_USD: "", GENERATION_CYCLE_CRON: "" });
    expect(env).toMatchObject({
      DAILY_BUDGET_USD: 1,
      GENERATION_CYCLE_CRON: "0 6 * * *",
      SCHEDULE_TZ: "UTC",
    });
    expect(envSchema.parse({ DAILY_BUDGET_USD: "2.5" }).DAILY_BUDGET_USD).toBe(2.5);
    expect(() => envSchema.parse({ DAILY_BUDGET_USD: "-1" })).toThrow();
    expect(() => envSchema.parse({ GENERATION_CYCLE_CRON: "every hour" })).toThrow();
  });

  it("rejects malformed URLs", () => {
    expect(() => envSchema.parse({ APP_BASE_URL: "not a url" })).toThrow();
  });
});

describe("integrations", () => {
  it("reports NOT_CONFIGURED with the missing variables", () => {
    const env = envSchema.parse({ R2_ACCOUNT_ID: "a", R2_BUCKET: "b" });
    expect(integrationStatus(env, "r2")).toEqual({
      status: "NOT_CONFIGURED",
      missing: ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"],
    });
    expect(() => requireIntegration(env, "r2")).toThrow(NotConfiguredError);
  });

  it("reports CONFIGURED when all variables are present", () => {
    const env = envSchema.parse({ NEBIUS_API_KEY: "k" });
    expect(integrationStatus(env, "nebius").status).toBe("CONFIGURED");
  });
});
