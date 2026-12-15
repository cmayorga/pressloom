/**
 * Integration test (real Postgres, no model calls): the daily budget is read from
 * model_usage; a job only starts when its cap fits in what is left today.
 *
 * Run: pnpm --filter @pressloom/worker-dispatcher test:int   (needs `pnpm services:up` and .env)
 */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { loadTestEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { decideDailyBudget, spentTodayUsd, startOfUtcDay } from "./budget.ts";

const env = loadTestEnv();
const prisma = getPrisma(env);
const tag = `budget-test-${randomUUID()}`;

const usage = (costUsd: number, createdAt: Date) => ({
  provider: "nebius",
  model: "test-model",
  profile: "FAST",
  inputTokens: 1,
  outputTokens: 1,
  costUsd,
  latencyMs: 1,
  ok: true,
  correlationId: tag,
  createdAt,
});

afterAll(async () => {
  await prisma.modelUsage.deleteMany({ where: { correlationId: tag } });
  await disconnectPrisma();
});

describe("daily model budget", () => {
  it("counts only today's spend (UTC day)", async () => {
    const now = new Date();
    const before = await spentTodayUsd(prisma, now);
    const yesterday = new Date(startOfUtcDay(now).getTime() - 60_000);
    await prisma.modelUsage.createMany({
      data: [usage(0.25, new Date()), usage(5, yesterday)],
    });
    const after = await spentTodayUsd(prisma, new Date());
    expect(after - before).toBeCloseTo(0.25, 6);
  });

  it("refuses a job whose cap does not fit in what is left today", async () => {
    const spent = await spentTodayUsd(prisma);
    const decision = decideDailyBudget(spent, spent + 0.01, 0.05);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.reason).toMatch(/^daily model budget/);
    expect(decideDailyBudget(spent, spent + 1, 0.05).allowed).toBe(true);
  });
});
