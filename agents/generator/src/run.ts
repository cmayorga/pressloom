import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@pressloom/database";
import { createCandidate, type Actor } from "@pressloom/editorial-engine";
import { logger, withRunContext } from "@pressloom/observability";
import {
  buildGeneratorGraph,
  type GenerationContext,
  type GeneratorDeps,
  type StoryResult,
} from "./graph.ts";
import { loadGenerationContext } from "./context.ts";

export const GENERATOR_ACTOR: Actor = { type: "agent", id: "generator" };
export const GENERATION_WORKFLOW = "daily-generation";

/** Calendar day in the editorial time zone, as a DATE value. */
export function runDateFor(now: Date, timeZone: string): Date {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return new Date(`${day}T00:00:00Z`);
}

export interface RunBatchOptions {
  models: Omit<GeneratorDeps, "persist">;
  /** "<type>:<id>" of whoever started the batch (scheduler, editor...). */
  createdBy: string;
  timeZone: string;
  jobId?: string;
  now?: Date;
  /**
   * Fill mode: only these (leaf) sections and this many candidates, e.g. to give empty
   * sections their first stories. Unknown keys are ignored; none left means all sections.
   */
  focus?: { sections?: readonly string[]; count?: number };
}

export interface BatchSummary {
  batchId: string;
  requested: number;
  produced: number;
  ideas: number;
  eligible: number;
  results: StoryResult[];
  errors: string[];
  status: "SUCCEEDED" | "FAILED";
}

/**
 * One daily batch: records a GenerationBatch and an AgentRun, runs the fixed graph and stores
 * candidates through createCandidate. Never approves or publishes anything.
 */
/** Narrows the sections and the number of candidates of a batch (fill mode). */
export function focusContext(
  context: GenerationContext,
  focus: RunBatchOptions["focus"],
): GenerationContext {
  if (!focus) return context;
  const wanted = new Set(focus.sections ?? []);
  const sections = context.sections.filter((s) => wanted.has(s.key));
  const count = focus.count ? Math.min(Math.max(Math.round(focus.count), 1), 8) : undefined;
  return {
    ...context,
    sections: sections.length ? sections : context.sections,
    config: count
      ? {
          ...context.config,
          generation: {
            ...context.config.generation,
            candidatesPerDay: count,
            ideasPerRun: Math.max(context.config.generation.ideasPerRun, count * 3),
          },
        }
      : context.config,
  };
}

export async function runDailyBatch(
  prisma: PrismaClient,
  opts: RunBatchOptions,
): Promise<BatchSummary> {
  const now = opts.now ?? new Date();
  const context = focusContext(await loadGenerationContext(prisma, now), opts.focus);
  const requested = context.config.generation.candidatesPerDay;
  const batch = await prisma.generationBatch.create({
    data: { runDate: runDateFor(now, opts.timeZone), requested, createdBy: opts.createdBy },
  });
  const correlationId = randomUUID();
  const run = await prisma.agentRun.create({
    data: {
      agent: "generator",
      workflow: GENERATION_WORKFLOW,
      threadId: batch.id,
      correlationId,
      status: "RUNNING",
      startedAt: new Date(),
      input: {
        requested,
        ideasPerRun: context.config.generation.ideasPerRun,
      } as Prisma.InputJsonValue,
      ...(opts.jobId && { jobId: opts.jobId }),
    },
  });

  const graph = buildGeneratorGraph({
    ...opts.models,
    persist: (input) => createCandidate(prisma, { ...input, batchId: batch.id }, GENERATOR_ACTOR),
  });

  try {
    const state = await withRunContext(
      {
        correlationId,
        workflow: GENERATION_WORKFLOW,
        agent: "generator",
        batchId: batch.id,
        ...(opts.jobId && { jobId: opts.jobId }),
      },
      () =>
        graph.invoke(
          { context },
          { recursionLimit: 20, ...(opts.models.signal && { signal: opts.models.signal }) },
        ),
    );
    const produced = state.results.filter((r) => r.ok).length;
    const errors = [
      ...state.errors,
      ...state.results.flatMap((r) => (r.ok ? [] : [`"${r.headline}": ${r.reason}`])),
    ];
    const summary: BatchSummary = {
      batchId: batch.id,
      requested,
      produced,
      ideas: state.ideas.length,
      eligible: state.selected.length,
      results: state.results,
      errors,
      status: "SUCCEEDED",
    };
    await finish(
      prisma,
      batch.id,
      run.id,
      summary,
      errors.length ? errors.join(" | ").slice(0, 4000) : null,
    );
    logger.info(
      { batchId: batch.id, requested, produced, ideas: summary.ideas },
      "generation batch finished",
    );
    return summary;
  } catch (e) {
    const message = (e as Error).message;
    await finish(
      prisma,
      batch.id,
      run.id,
      {
        batchId: batch.id,
        requested,
        produced: 0,
        ideas: 0,
        eligible: 0,
        results: [],
        errors: [message],
        status: "FAILED",
      },
      message,
    );
    throw e;
  }
}

async function finish(
  prisma: PrismaClient,
  batchId: string,
  runId: string,
  s: BatchSummary,
  error: string | null,
): Promise<void> {
  const produced = await prisma.article.count({ where: { batchId } });
  await prisma.$transaction([
    prisma.generationBatch.update({
      where: { id: batchId },
      data: { status: s.status, produced, error, finishedAt: new Date() },
    }),
    prisma.agentRun.update({
      where: { id: runId },
      data: {
        status: s.status,
        finishedAt: new Date(),
        error,
        output: {
          produced,
          ideas: s.ideas,
          eligible: s.eligible,
          results: s.results,
        } as Prisma.InputJsonValue,
      },
    }),
  ]);
}
