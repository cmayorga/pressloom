import { BaseCallbackHandler } from "@langchain/core/callbacks/base";
import type { Serialized } from "@langchain/core/load/serializable";
import type { BaseMessage } from "@langchain/core/messages";
import type { LLMResult } from "@langchain/core/outputs";
import { currentRunContext, logger, type RunContext } from "@pressloom/observability";
import { estimateCostUsd, type ModelInfo } from "./catalog.ts";
import type { ModelProfile } from "./profiles.ts";

export interface ModelUsageRecord {
  provider: "nebius" | "runpod";
  model: string;
  profile: ModelProfile | "IMAGE";
  inputTokens: number;
  outputTokens: number;
  costUsd?: number;
  latencyMs: number;
  ok: boolean;
  error?: string;
  context?: Partial<RunContext>;
  at: Date;
}

/** Where usage records go. The database sink arrives with packages/database. */
export interface UsageSink {
  record(entry: ModelUsageRecord): void | Promise<void>;
}

export class LogUsageSink implements UsageSink {
  record(entry: ModelUsageRecord): void {
    logger.info({ usage: entry }, "model usage");
  }
}

export class MemoryUsageSink implements UsageSink {
  readonly entries: ModelUsageRecord[] = [];
  record(entry: ModelUsageRecord): void {
    this.entries.push(entry);
  }
  totalCostUsd(): number {
    return this.entries.reduce((s, e) => s + (e.costUsd ?? 0), 0);
  }
}

interface Pending {
  started: number;
  context: RunContext | undefined;
}

interface UsageMetadata {
  input_tokens?: number;
  output_tokens?: number;
}

/** Records tokens, cost and latency for every chat-model call. Never logs prompts or keys. */
export class UsageCallbackHandler extends BaseCallbackHandler {
  name = "pressloom-usage";
  private readonly pending = new Map<string, Pending>();

  constructor(
    private readonly sink: UsageSink,
    private readonly model: string,
    private readonly profile: ModelProfile,
    private readonly info: ModelInfo | undefined,
  ) {
    super();
  }

  override handleChatModelStart(_llm: Serialized, _messages: BaseMessage[][], runId: string): void {
    this.pending.set(runId, { started: Date.now(), context: currentRunContext() });
  }

  override async handleLLMEnd(output: LLMResult, runId: string): Promise<void> {
    const p = this.take(runId);
    let input = 0;
    let out = 0;
    for (const gens of output.generations) {
      for (const g of gens) {
        const usage = (g as { message?: { usage_metadata?: UsageMetadata } }).message
          ?.usage_metadata;
        input += usage?.input_tokens ?? 0;
        out += usage?.output_tokens ?? 0;
      }
    }
    const costUsd = estimateCostUsd(this.info, input, out);
    await this.emit(p, {
      inputTokens: input,
      outputTokens: out,
      ...(costUsd !== undefined && { costUsd }),
      ok: true,
    });
  }

  override async handleLLMError(err: unknown, runId: string): Promise<void> {
    const p = this.take(runId);
    await this.emit(p, {
      inputTokens: 0,
      outputTokens: 0,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }

  private take(runId: string): Pending {
    const p = this.pending.get(runId) ?? { started: Date.now(), context: currentRunContext() };
    this.pending.delete(runId);
    return p;
  }

  private async emit(
    p: Pending,
    rest: Pick<ModelUsageRecord, "inputTokens" | "outputTokens" | "ok"> &
      Partial<Pick<ModelUsageRecord, "costUsd" | "error">>,
  ): Promise<void> {
    try {
      await this.sink.record({
        provider: "nebius",
        model: this.model,
        profile: this.profile,
        latencyMs: Date.now() - p.started,
        ...(p.context && { context: p.context }),
        at: new Date(),
        ...rest,
      });
    } catch (e) {
      logger.error({ err: e }, "usage sink failed");
    }
  }
}

/** The slice of a Prisma client that DbUsageSink needs (keeps this package DB-agnostic). */
export interface ModelUsageStore {
  modelUsage: { create(args: { data: Record<string, unknown> }): Promise<unknown> };
}

/** Persists model usage to `model_usage`, linked to the agent run when known. */
export class DbUsageSink implements UsageSink {
  constructor(
    private readonly db: ModelUsageStore,
    private readonly agentRunId?: string,
  ) {}

  async record(e: ModelUsageRecord): Promise<void> {
    await this.db.modelUsage.create({
      data: {
        provider: e.provider,
        model: e.model,
        profile: e.profile,
        inputTokens: e.inputTokens,
        outputTokens: e.outputTokens,
        costUsd: e.costUsd ?? null,
        latencyMs: e.latencyMs,
        ok: e.ok,
        error: e.error ?? null,
        agent: e.context?.agent ?? null,
        workflow: e.context?.workflow ?? null,
        correlationId: e.context?.correlationId ?? null,
        batchId: e.context?.batchId ?? null,
        articleId: e.context?.articleId ?? null,
        agentRunId: this.agentRunId ?? null,
      },
    });
  }
}
