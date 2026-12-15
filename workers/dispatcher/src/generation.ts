import type { Env } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import { runDailyBatch, runDateFor, type BatchSummary } from "@pressloom/agent-generator";
import { modelIdFor, ModelRouter } from "@pressloom/model-router";
import { QUEUES } from "@pressloom/jobs";
import { logger } from "@pressloom/observability";
import { decideDailyBudget, spentTodayUsd, DailyBudgetExceededError } from "./budget.ts";
import { BudgetGuard, PrismaUsageSink } from "./usage-sink.ts";

export const GENERATION_QUEUE = QUEUES.generation;
export const DAILY_GENERATION_SCHEDULER = "daily-generation";

export interface GenerationJobInput {
  /** "<type>:<id>" of whoever asked: "system:scheduler", "user:<id>"... */
  createdBy: string;
  /** Scheduled runs skip a day that already has a successful batch; manual runs force. */
  force?: boolean | undefined;
  jobId?: string;
  /** Fill mode: only these sections, this many candidates (see runDailyBatch). */
  sections?: string[] | undefined;
  count?: number | undefined;
}

export type GenerationJobResult =
  { skipped: true; reason: string } | ({ skipped: false; spentUsd: number } & BatchSummary);

/**
 * One generation batch under the cost controls: it only starts if its cap fits in
 * today's budget, and a BudgetGuard aborts it if it ever spends more than the cap.
 */
export async function runGenerationJob(
  env: Env,
  prisma: PrismaClient,
  input: GenerationJobInput,
): Promise<GenerationJobResult> {
  if (!input.force) {
    const done = await prisma.generationBatch.findFirst({
      where: { runDate: runDateFor(new Date(), env.SCHEDULE_TZ), status: "SUCCEEDED" },
      select: { id: true },
    });
    if (done) return { skipped: true, reason: `batch ${done.id} already succeeded today` };
  }
  const decision = decideDailyBudget(
    await spentTodayUsd(prisma),
    env.DAILY_BUDGET_USD,
    env.GENERATION_JOB_CAP_USD,
  );
  if (!decision.allowed) throw new DailyBudgetExceededError(decision.reason);

  const guard = new BudgetGuard(new PrismaUsageSink(prisma), env.GENERATION_JOB_CAP_USD);
  const router = new ModelRouter(env, { sink: guard, maxRetries: 2, timeoutMs: 240_000 });
  await router.loadCatalog(); // prices for cost tracking
  const id = (p: "WRITING" | "REASONING" | "FAST") => modelIdFor(env, p) ?? "unknown";
  const summary = await runDailyBatch(prisma, {
    createdBy: input.createdBy,
    timeZone: env.SCHEDULE_TZ,
    ...(input.jobId && { jobId: input.jobId }),
    ...((input.sections?.length || input.count) && {
      focus: {
        ...(input.sections?.length && { sections: input.sections }),
        ...(input.count && { count: input.count }),
      },
    }),
    models: {
      // Reasoning models think before answering: bounded effort and generous output budgets,
      // or they spend everything thinking and return nothing (measured 2026-12-05).
      writer: router.chat("WRITING", {
        temperature: 0.9,
        maxTokens: 16_000,
        reasoningEffort: "medium",
      }),
      critic: router.chat("REASONING", {
        temperature: 0.3,
        maxTokens: 8_000,
        reasoningEffort: "low",
      }),
      scorer: router.chat("REASONING", {
        temperature: 0.2,
        maxTokens: 6_000,
        reasoningEffort: "low",
      }),
      modelIds: { writer: id("WRITING"), critic: id("REASONING"), scorer: id("REASONING") },
      signal: guard.signal,
    },
  });
  logger.info(
    { batchId: summary.batchId, produced: summary.produced, spentUsd: guard.spentUsd },
    "generation job done",
  );
  return { skipped: false, spentUsd: guard.spentUsd, ...summary };
}
