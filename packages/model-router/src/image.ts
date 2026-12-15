import { integrationStatus, NotConfiguredError, type Env } from "@pressloom/config";
import { currentRunContext, logger } from "@pressloom/observability";
import { z } from "zod";
import { LogUsageSink, type UsageSink } from "./usage.ts";

/**
 * Output shape. Landscape is the hero / Open Graph image; square and portrait are for the
 * Instagram feed and stories.
 */
export const IMAGE_ASPECTS = ["landscape", "square", "portrait"] as const;
export type ImageAspect = (typeof IMAGE_ASPECTS)[number];

/** Request for one image. */
export const imageRequestSchema = z.object({
  prompt: z.string().trim().min(3).max(2000),
  aspect: z.enum(IMAGE_ASPECTS).default("landscape"),
  /** Omit for a random seed; the one used is returned so the image can be reproduced. */
  seed: z
    .number()
    .int()
    .min(0)
    .max(2 ** 31 - 1)
    .optional(),
});
export type ImageRequest = z.input<typeof imageRequestSchema>;

/**
 * How each public endpoint takes its size. They do not agree: Z-Image takes a fixed `size`
 * list, Pruna an `aspect_ratio`, and Flux schnell documents width/height but ignores them
 * (always 1024×1024, checked 2026-12-06). Unknown endpoints get the Flux shape.
 */
interface EndpointPreset {
  input(aspect: ImageAspect): Record<string, unknown>;
  format: Record<string, unknown>;
}

const PRESETS: Record<string, EndpointPreset> = {
  "z-image-turbo": {
    input: (a) => ({
      size: { landscape: "1280*720", square: "1024*1024", portrait: "720*1280" }[a],
    }),
    format: { output_format: "jpeg" },
  },
  "p-image-t2i": {
    input: (a) => ({ aspect_ratio: { landscape: "16:9", square: "1:1", portrait: "9:16" }[a] }),
    format: {},
  },
};
const FLUX_PRESET: EndpointPreset = {
  input: (a) =>
    ({
      landscape: { width: 1216, height: 640 },
      square: { width: 1024, height: 1024 },
      portrait: { width: 640, height: 1216 },
    })[a],
  format: { num_inference_steps: 4, image_format: "jpeg" },
};

export interface GeneratedImage {
  bytes: Buffer;
  contentType: string;
  provider: "runpod";
  model: string;
  prompt: string;
  aspect: ImageAspect;
  seed: number;
  costUsd: number;
  latencyMs: number;
}

const jobSchema = z.object({
  id: z.string(),
  status: z.string(),
  error: z.unknown().optional(),
  output: z
    .object({
      // Public endpoints return the URL as `result`; older docs call it `image_url`.
      result: z.url().optional(),
      image_url: z.url().optional(),
      cost: z.number().nonnegative().optional(),
    })
    .passthrough()
    .optional(),
});
type Job = z.infer<typeof jobSchema>;

const TERMINAL_FAIL = new Set(["FAILED", "CANCELLED", "TIMED_OUT"]);

export class ImageGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageGenerationError";
  }
}

export interface ImageGeneratorOptions {
  sink?: UsageSink;
  fetchImpl?: typeof fetch;
  /** Total time allowed for one image, queue included. */
  timeoutMs?: number;
  pollIntervalMs?: number;
}

/**
 * Text-to-image through a RunPod public endpoint (Z-Image Turbo by default): pay per
 * image, nothing to deploy and no fixed cost. Result URLs expire in 7 days, so the
 * bytes are downloaded right away and the caller stores them.
 */
export class ImageGenerator {
  private readonly sink: UsageSink;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly pollIntervalMs: number;

  constructor(
    private readonly env: Env,
    opts: ImageGeneratorOptions = {},
  ) {
    this.sink = opts.sink ?? new LogUsageSink();
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.timeoutMs = opts.timeoutMs ?? 180_000;
    this.pollIntervalMs = opts.pollIntervalMs ?? 2_000;
  }

  status(): "CONFIGURED" | "NOT_CONFIGURED" {
    return integrationStatus(this.env, "runpod").status;
  }

  get model(): string {
    return this.env.RUNPOD_IMAGE_ENDPOINT;
  }

  private apiKey(): string {
    const report = integrationStatus(this.env, "runpod");
    if (report.status === "NOT_CONFIGURED") throw new NotConfiguredError("runpod", report.missing);
    return this.env.RUNPOD_API_KEY as string;
  }

  private url(path: string): string {
    return `${this.env.RUNPOD_BASE_URL.replace(/\/$/, "")}/${this.model}/${path}`;
  }

  async generate(request: ImageRequest): Promise<GeneratedImage> {
    const key = this.apiKey();
    const req = imageRequestSchema.parse(request);
    const seed = req.seed ?? Math.floor(Math.random() * 2 ** 31);
    const preset = PRESETS[this.model] ?? FLUX_PRESET;
    const started = Date.now();
    const context = currentRunContext();
    try {
      let job = await this.call(key, "runsync", {
        method: "POST",
        body: JSON.stringify({
          input: { prompt: req.prompt, seed, ...preset.input(req.aspect), ...preset.format },
        }),
      });
      while (job.status !== "COMPLETED") {
        if (TERMINAL_FAIL.has(job.status)) {
          throw new ImageGenerationError(`RunPod job ${job.status}: ${describe(job.error)}`);
        }
        if (Date.now() - started > this.timeoutMs) {
          await this.call(key, `cancel/${job.id}`, { method: "POST" }).catch(() => undefined);
          throw new ImageGenerationError(`RunPod job timed out after ${this.timeoutMs} ms`);
        }
        await sleep(this.pollIntervalMs);
        job = await this.call(key, `status/${job.id}`, { method: "GET" });
      }
      const imageUrl = job.output?.result ?? job.output?.image_url;
      if (!job.output || !imageUrl) {
        throw new ImageGenerationError(
          `RunPod job completed without an image URL: ${describe(job.output)}`,
        );
      }
      const img = await this.fetchImpl(imageUrl, {
        signal: AbortSignal.timeout(60_000),
      });
      if (!img.ok) throw new ImageGenerationError(`image download responded ${img.status}`);
      const bytes = Buffer.from(await img.arrayBuffer());
      const costUsd = job.output.cost ?? this.env.RUNPOD_IMAGE_USD_PER_IMAGE;
      const result: GeneratedImage = {
        bytes,
        contentType: img.headers.get("content-type") ?? "image/jpeg",
        provider: "runpod",
        model: this.model,
        prompt: req.prompt,
        aspect: req.aspect,
        seed,
        costUsd,
        latencyMs: Date.now() - started,
      };
      await this.record({ ok: true, costUsd, started, context });
      return result;
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      await this.record({ ok: false, error, started, context });
      throw e instanceof ImageGenerationError ? e : new ImageGenerationError(error);
    }
  }

  private async call(key: string, path: string, init: RequestInit): Promise<Job> {
    const res = await this.fetchImpl(this.url(path), {
      ...init,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(90_000),
    });
    const body: unknown = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new ImageGenerationError(
        `RunPod ${path.split("/")[0]} responded ${res.status}: ${describe(body)}`,
      );
    }
    return jobSchema.parse(body);
  }

  private async record(r: {
    ok: boolean;
    started: number;
    context: ReturnType<typeof currentRunContext>;
    costUsd?: number;
    error?: string;
  }): Promise<void> {
    try {
      await this.sink.record({
        provider: "runpod",
        model: this.model,
        profile: "IMAGE",
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - r.started,
        ok: r.ok,
        ...(r.costUsd !== undefined && { costUsd: r.costUsd }),
        ...(r.error !== undefined && { error: r.error }),
        ...(r.context && { context: r.context }),
        at: new Date(),
      });
    } catch (e) {
      logger.error({ err: e }, "usage sink failed");
    }
  }
}

function describe(v: unknown): string {
  if (typeof v === "string") return v.slice(0, 300);
  try {
    return JSON.stringify(v).slice(0, 300);
  } catch {
    return String(v);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
