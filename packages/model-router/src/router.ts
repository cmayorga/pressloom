import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";
import { integrationStatus, NotConfiguredError, type Env } from "@pressloom/config";
import { fetchCatalog, type ModelInfo } from "./catalog.ts";
import { CHAT_PROFILES, modelIdFor, type ChatProfile, type ModelProfile } from "./profiles.ts";
import { LogUsageSink, UsageCallbackHandler, type UsageSink } from "./usage.ts";

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  /** Requires a model whose catalog modality accepts images. */
  needsVision?: boolean;
  /**
   * Thinking budget of reasoning models (GLM, DeepSeek...), sent as `reasoning_effort`.
   * Without it they may spend the whole output budget thinking and return nothing.
   */
  reasoningEffort?: "low" | "medium" | "high";
}

export interface ModelRouterOptions {
  sink?: UsageSink;
  timeoutMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
}

export type ProfileHealth =
  | { status: "OK"; model: string }
  | { status: "NOT_CONFIGURED" }
  | { status: "MODEL_NOT_FOUND"; model: string }
  | { status: "NO_ACCESS"; model: string; reason: string }
  | { status: "INCOMPATIBLE"; model: string; reason: string };

/** Default embedding size (pgvector HNSW indexes at most 2000 dims). */
export const EMBEDDING_DIMENSIONS = 1536;

export class ModelRouter {
  private catalog: Map<string, ModelInfo> | undefined;
  private readonly sink: UsageSink;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;

  constructor(
    private readonly env: Env,
    private readonly opts: ModelRouterOptions = {},
  ) {
    this.sink = opts.sink ?? new LogUsageSink();
    this.timeoutMs = opts.timeoutMs ?? 120_000;
    this.maxRetries = opts.maxRetries ?? 3;
  }

  private apiKey(): string {
    const report = integrationStatus(this.env, "nebius");
    if (report.status === "NOT_CONFIGURED") throw new NotConfiguredError("nebius", report.missing);
    return this.env.NEBIUS_API_KEY as string;
  }

  private requireModel(profile: ModelProfile): string {
    const id = modelIdFor(this.env, profile);
    if (!id) throw new NotConfiguredError("nebius", [`model for profile ${profile}`]);
    return id;
  }

  /** Loads the account's model catalog once; used for capabilities and pricing. */
  async loadCatalog(): Promise<Map<string, ModelInfo>> {
    if (!this.catalog) {
      const list = await fetchCatalog(this.env.NEBIUS_BASE_URL, this.apiKey(), this.opts.fetchImpl);
      this.catalog = new Map(list.map((m) => [m.id, m]));
    }
    return this.catalog;
  }

  modelInfo(id: string): ModelInfo | undefined {
    return this.catalog?.get(id);
  }

  chat(profile: ChatProfile, options: ChatOptions = {}): ChatOpenAI {
    const model = this.requireModel(profile);
    const info = this.modelInfo(model);
    if (options.needsVision && info && !info.vision) {
      throw new Error(`Model ${model} (${profile}) does not accept images`);
    }
    return new ChatOpenAI({
      model,
      apiKey: this.apiKey(),
      configuration: {
        baseURL: this.env.NEBIUS_BASE_URL,
        ...(this.opts.fetchImpl && { fetch: this.opts.fetchImpl }),
      },
      useResponsesApi: false,
      timeout: this.timeoutMs,
      maxRetries: this.maxRetries,
      ...(options.temperature !== undefined && { temperature: options.temperature }),
      ...(options.maxTokens !== undefined && { maxTokens: options.maxTokens }),
      ...(options.reasoningEffort && {
        modelKwargs: { reasoning_effort: options.reasoningEffort },
      }),
      callbacks: [new UsageCallbackHandler(this.sink, model, profile, info)],
      metadata: { pressloom_profile: profile, provider: "nebius" },
    });
  }

  /** Embeddings (e.g. to detect repeated ideas). Nebius honours `dimensions`. */
  embeddings(dimensions: number = EMBEDDING_DIMENSIONS): OpenAIEmbeddings {
    const model = this.requireModel("EMBEDDING");
    return new OpenAIEmbeddings({
      model,
      apiKey: this.apiKey(),
      configuration: { baseURL: this.env.NEBIUS_BASE_URL },
      timeout: this.timeoutMs,
      maxRetries: this.maxRetries,
      dimensions,
    });
  }

  /**
   * Checks every profile against the live catalog. Never throws for missing config.
   * The catalog lists models the account may not be entitled to, so `probe: true`
   * also sends a 1-token request per OK profile (negligible cost).
   */
  async health(options: { probe?: boolean } = {}): Promise<Record<ModelProfile, ProfileHealth>> {
    const result = await this.catalogHealth();
    if (!options.probe) return result;
    await Promise.all(
      (Object.keys(result) as ModelProfile[]).map(async (p) => {
        const h = result[p];
        if (h.status !== "OK") return;
        const reason = await this.probe(p, h.model);
        if (reason) result[p] = { status: "NO_ACCESS", model: h.model, reason };
      }),
    );
    return result;
  }

  /** Returns an error message if the model cannot be used, undefined if it answered. */
  private async probe(profile: ModelProfile, model: string): Promise<string | undefined> {
    const fetchImpl = this.opts.fetchImpl ?? fetch;
    const embedding = profile === "EMBEDDING";
    const res = await fetchImpl(
      `${this.env.NEBIUS_BASE_URL.replace(/\/$/, "")}${embedding ? "/embeddings" : "/chat/completions"}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${this.apiKey()}`, "Content-Type": "application/json" },
        body: JSON.stringify(
          embedding
            ? { model, input: "ping" }
            : { model, messages: [{ role: "user", content: "ping" }], max_tokens: 1 },
        ),
        signal: AbortSignal.timeout(30_000),
      },
    ).catch((e: unknown) => e as Error);
    if (res instanceof Error) return res.message;
    if (res.ok) return undefined;
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    return `${res.status} ${body.error?.message ?? res.statusText}`;
  }

  private async catalogHealth(): Promise<Record<ModelProfile, ProfileHealth>> {
    const profiles: ModelProfile[] = [...CHAT_PROFILES, "EMBEDDING", "RERANKING"];
    const result = {} as Record<ModelProfile, ProfileHealth>;
    if (integrationStatus(this.env, "nebius").status === "NOT_CONFIGURED") {
      for (const p of profiles) result[p] = { status: "NOT_CONFIGURED" };
      return result;
    }
    const catalog = await this.loadCatalog();
    for (const p of profiles) {
      const id = modelIdFor(this.env, p);
      const info = id ? catalog.get(id) : undefined;
      if (!id) result[p] = { status: "NOT_CONFIGURED" };
      else if (!info) result[p] = { status: "MODEL_NOT_FOUND", model: id };
      else if (p === "EMBEDDING" && !info.embedding)
        result[p] = { status: "INCOMPATIBLE", model: id, reason: "not an embedding model" };
      else if (p !== "EMBEDDING" && p !== "RERANKING" && info.embedding)
        result[p] = { status: "INCOMPATIBLE", model: id, reason: "embedding model used for chat" };
      else if (p === "MULTIMODAL" && !info.vision)
        result[p] = { status: "INCOMPATIBLE", model: id, reason: "model does not accept images" };
      else result[p] = { status: "OK", model: id };
    }
    return result;
  }
}
