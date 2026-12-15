import { z } from "zod";
import type { Env } from "@pressloom/config";
import { createJobBackend, type JobBackend, type QueuePolicy } from "./backend.ts";
export { queueDriver } from "@pressloom/config";

export {
  createJobBackend,
  createRedis,
  type JobBackend,
  type JobView,
  type QueueDriver,
  type QueuePolicy,
  type Schedule,
} from "./backend.ts";

/**
 * Queue names and job payloads shared by producers (dashboard, dispatcher) and the workers
 * that consume them (workers/dispatcher). Payloads are validated on both sides.
 */
export const QUEUES = {
  generation: "generation",
  images: "images",
  publisher: "publisher",
  social: "social",
  socialMetrics: "social-metrics",
  /** Domain events relayed from the transactional outbox. */
  domainEvents: "domain-events",
} as const;

const actor = z.string().regex(/^(agent|worker|user|system):.+$/);

export const generationJobInput = z.object({
  /** "<type>:<id>" of whoever asked: "system:scheduler", "user:<id>"... */
  createdBy: actor,
  /** Scheduled runs skip a day that already has a successful batch; manual runs force. */
  force: z.boolean().optional(),
});
export type GenerationJobData = z.infer<typeof generationJobInput>;

export const imageJobInput = z.object({
  articleId: z.uuid(),
  createdBy: actor,
  /** Replace an existing hero ("regenerar la imagen"). */
  force: z.boolean().optional(),
  /** Overrides the generator's scene description (an editor's own prompt, in English). */
  scene: z.string().trim().min(10).max(1500).optional(),
  seed: z.number().int().nonnegative().optional(),
});
export type ImageJobData = z.infer<typeof imageJobInput>;

export const socialJobInput = z.object({
  articleId: z.uuid(),
  network: z.enum(["FACEBOOK", "INSTAGRAM"]),
  createdBy: actor,
  /** An editor's "reintentar" after a failure or an interrupted attempt. */
  retry: z.boolean().optional(),
});
export type SocialJobData = z.infer<typeof socialJobInput>;

/** Retries and retention per queue (both queue drivers apply them). */
export const QUEUE_POLICIES: Record<string, QueuePolicy> = {
  [QUEUES.generation]: { attempts: 1, lockMs: 15 * 60_000, keepCompleted: 100, keepFailed: 500 },
  [QUEUES.images]: {
    attempts: 3,
    backoffMs: 30_000,
    lockMs: 5 * 60_000,
    keepCompleted: 500,
    keepFailed: 1000,
  },
  /** Few retries: posting twice is worse than not posting (the row guards it anyway). */
  [QUEUES.social]: {
    attempts: 3,
    backoffMs: 60_000,
    lockMs: 5 * 60_000,
    keepCompleted: 500,
    keepFailed: 1000,
  },
  [QUEUES.publisher]: { attempts: 1, keepCompleted: 50, keepFailed: 200 },
  [QUEUES.socialMetrics]: { attempts: 1, keepCompleted: 20, keepFailed: 50 },
  [QUEUES.domainEvents]: { attempts: 1, keepCompleted: 1000, keepFailed: 5000 },
};

/** The job queues of this install, with the house policies. */
export const createJobs = (env: Env): JobBackend => createJobBackend(env, QUEUE_POLICIES);

/** Producer side: what the dashboard can ask the workers to do. */
export class JobClient {
  constructor(private readonly jobs: JobBackend) {}

  /** "Another batch": one manual batch now. */
  async requestGeneration(data: GenerationJobData): Promise<string> {
    return this.jobs.add(QUEUES.generation, "manual-generation", generationJobInput.parse(data));
  }

  /**
   * One hero image. Automatic requests are deduplicated per story; an editor's regeneration
   * always gets a fresh job.
   */
  async requestImage(data: ImageJobData): Promise<string> {
    const input = imageJobInput.parse(data);
    return this.jobs.add(
      QUEUES.images,
      "hero-image",
      input,
      input.force ? {} : { jobId: `hero-${input.articleId}` },
    );
  }

  /**
   * One post of a published story on one network, asked by an editor. Always a fresh job:
   * the worker's social_posts row is what refuses to post twice.
   */
  async requestSocialPost(data: SocialJobData): Promise<string> {
    return this.jobs.add(QUEUES.social, "social-post", socialJobInput.parse(data));
  }

  /** Jobs waiting or running, for the dashboard's status line. */
  async pending(): Promise<{ generation: number; images: number }> {
    const [generation, images] = await Promise.all([
      // Not delayed: the daily scheduler always keeps one delayed job for the next run.
      this.jobs.pending(QUEUES.generation),
      this.jobs.pending(QUEUES.images, { delayed: true }),
    ]);
    return { generation, images };
  }

  async close(): Promise<void> {
    await this.jobs.close();
  }
}
