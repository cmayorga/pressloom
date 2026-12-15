import { describe, expect, it } from "vitest";
import { MemoryUsageSink } from "@pressloom/model-router";
import { decideDailyBudget, startOfUtcDay } from "./budget.ts";
import { BudgetGuard } from "./usage-sink.ts";

describe("daily budget", () => {
  it("starts the UTC day at midnight", () => {
    expect(startOfUtcDay(new Date("2026-12-05T23:30:00+01:00")).toISOString()).toBe(
      "2026-12-05T00:00:00.000Z",
    );
  });

  it("allows a job only when its whole cap fits", () => {
    expect(decideDailyBudget(0.5, 1, 0.4)).toEqual({ allowed: true, remainingUsd: 0.5 });
    const refused = decideDailyBudget(0.9, 1, 0.4);
    expect(refused.allowed).toBe(false);
    if (!refused.allowed) expect(refused.reason).toMatch(/^daily model budget/);
  });
});

describe("BudgetGuard", () => {
  it("aborts the run once spend passes the cap", async () => {
    const guard = new BudgetGuard(new MemoryUsageSink(), 0.01);
    const entry = {
      provider: "nebius" as const,
      model: "m",
      profile: "FAST" as const,
      inputTokens: 1,
      outputTokens: 1,
      latencyMs: 1,
      ok: true,
      at: new Date(),
    };
    await guard.record({ ...entry, costUsd: 0.005 });
    expect(guard.signal.aborted).toBe(false);
    await guard.record({ ...entry, costUsd: 0.01 });
    expect(guard.signal.aborted).toBe(true);
  });
});
