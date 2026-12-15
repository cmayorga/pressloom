import type { PrismaClient } from "@pressloom/database";
import {
  DbUsageSink,
  type ModelUsageRecord,
  type ModelUsageStore,
  type UsageSink,
} from "@pressloom/model-router";

/**
 * Wraps a sink and aborts the run once its spend passes the budget. The router
 * reports usage after every call, so a run overshoots by at most one call.
 */
export class BudgetGuard implements UsageSink {
  private spent = 0;
  private readonly controller = new AbortController();

  constructor(
    private readonly inner: UsageSink,
    readonly maxCostUsd: number,
  ) {}

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  get spentUsd(): number {
    return this.spent;
  }

  async record(e: ModelUsageRecord): Promise<void> {
    await this.inner.record(e);
    this.spent += e.costUsd ?? 0;
    if (this.spent > this.maxCostUsd && !this.controller.signal.aborted) {
      this.controller.abort(new BudgetExceededError(this.spent, this.maxCostUsd));
    }
  }
}

export class BudgetExceededError extends Error {
  constructor(spent: number, max: number) {
    super(`model budget exceeded: ${spent.toFixed(4)} USD > ${max} USD`);
    this.name = "BudgetExceededError";
  }
}

/** Persists model usage to `model_usage` (kept under this name for the dispatcher). */
export class PrismaUsageSink extends DbUsageSink {
  constructor(prisma: PrismaClient, agentRunId?: string) {
    super(prisma as unknown as ModelUsageStore, agentRunId);
  }
}
