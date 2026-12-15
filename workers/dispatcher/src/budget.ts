import type { PrismaClient } from "@pressloom/database";

/**
 * Daily model budget. The day is the UTC calendar day: a morning schedule keeps every run of
 * a day inside the same budget, where a rolling 24 h window would let yesterday's runs block
 * today's.
 */
export const startOfUtcDay = (now: Date): Date =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** Model spend recorded since 00:00 UTC (every workflow, including manual runs). */
export async function spentTodayUsd(prisma: PrismaClient, now = new Date()): Promise<number> {
  const agg = await prisma.modelUsage.aggregate({
    where: { createdAt: { gte: startOfUtcDay(now) } },
    _sum: { costUsd: true },
  });
  return Number(agg._sum.costUsd ?? 0);
}

/** Prefix of every refusal; also marks queue jobs that were refused without doing work. */
export const DAILY_BUDGET_REASON = "daily model budget";

export type DailyBudgetDecision =
  | { allowed: true; remainingUsd: number }
  | { allowed: false; remainingUsd: number; reason: string };

/**
 * A job only starts when its whole per-job cap fits in what is left today. Combined with
 * the per-job BudgetGuard, the day can overshoot by at most one model call.
 */
export function decideDailyBudget(
  spentUsd: number,
  dailyBudgetUsd: number,
  jobCapUsd: number,
): DailyBudgetDecision {
  const remainingUsd = Math.max(0, dailyBudgetUsd - spentUsd);
  if (jobCapUsd <= remainingUsd) return { allowed: true, remainingUsd };
  return {
    allowed: false,
    remainingUsd,
    reason: `${DAILY_BUDGET_REASON}: ${spentUsd.toFixed(4)} USD spent of ${dailyBudgetUsd} USD, job needs ${jobCapUsd} USD`,
  };
}

export class DailyBudgetExceededError extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "DailyBudgetExceededError";
  }
}
