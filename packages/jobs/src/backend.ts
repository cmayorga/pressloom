import { createHash } from "node:crypto";
import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";
import { PgBoss } from "pg-boss";
import { queueDriver, requireIntegration, type Env } from "@pressloom/config";

/**
 * Job queues behind one small interface, with two drivers:
 * - "redis": BullMQ on Redis (production).
 * - "postgres": pg-boss on the application's own PostgreSQL (no Redis needed: local
 *   development without Docker, small installs). Jobs live in the `pgboss` schema.
 * Producers (the dashboard) and consumers (workers/dispatcher) must use the same driver.
 */
export type QueueDriver = "redis" | "postgres";

/** Retry and retention policy of one queue; both drivers apply it. */
export interface QueuePolicy {
  attempts: number;
  /** First retry delay; later retries back off exponentially. */
  backoffMs?: number;
  /** How long a running job may take before it is considered stalled. */
  lockMs?: number;
  keepCompleted: number;
  keepFailed: number;
}

export interface JobView<T> {
  id: string;
  data: T;
  /** When the job was created (ms since epoch). */
  timestamp: number;
}

export type Schedule = { cron: string; tz: string } | { everyMinutes: number };

export interface JobBackend {
  readonly driver: QueueDriver;
  /** Adds a job. With `jobId`, adding the same id again is a no-op (idempotent producers). */
  add(queue: string, name: string, data: object, opts?: { jobId?: string }): Promise<string>;
  /** Consumes a queue; the handler's throw is a failed attempt. */
  work<T>(
    queue: string,
    handler: (job: JobView<T>) => Promise<unknown>,
    opts: { concurrency: number },
  ): Promise<void>;
  /** Creates or replaces a recurring job. */
  schedule(
    queue: string,
    id: string,
    when: Schedule,
    job: { name: string; data: object },
  ): Promise<void>;
  /** Jobs waiting or running (and, if asked, delayed). */
  pending(queue: string, opts?: { delayed?: boolean }): Promise<number>;
  close(): Promise<void>;
}

export function createJobBackend(env: Env, policies: Record<string, QueuePolicy>): JobBackend {
  return queueDriver(env) === "redis"
    ? new BullBackend(createRedis(env), policies)
    : new PgBossBackend(env, policies);
}

/** BullMQ needs `maxRetriesPerRequest: null` (blocking commands). */
export function createRedis(env: Env): Redis {
  requireIntegration(env, "redis");
  return new Redis(env.REDIS_URL as string, { maxRetriesPerRequest: null });
}

const DEFAULT_POLICY: QueuePolicy = { attempts: 1, keepCompleted: 1000, keepFailed: 5000 };

class BullBackend implements JobBackend {
  readonly driver = "redis" as const;
  private readonly queues = new Map<string, Queue>();
  private readonly workers: Worker[] = [];

  constructor(
    private readonly connection: Redis,
    private readonly policies: Record<string, QueuePolicy>,
  ) {}

  private policy(name: string): QueuePolicy {
    return this.policies[name] ?? DEFAULT_POLICY;
  }

  private queue(name: string): Queue {
    let q = this.queues.get(name);
    if (!q) {
      const p = this.policy(name);
      q = new Queue(name, {
        connection: this.connection,
        defaultJobOptions: {
          attempts: p.attempts,
          ...(p.backoffMs && { backoff: { type: "exponential", delay: p.backoffMs } }),
          removeOnComplete: p.keepCompleted,
          removeOnFail: p.keepFailed,
        },
      });
      this.queues.set(name, q);
    }
    return q;
  }

  async add(queue: string, name: string, data: object, opts: { jobId?: string } = {}) {
    const job = await this.queue(queue).add(name, data, opts.jobId ? { jobId: opts.jobId } : {});
    return job.id ?? "";
  }

  async work<T>(
    queue: string,
    handler: (job: JobView<T>) => Promise<unknown>,
    opts: { concurrency: number },
  ): Promise<void> {
    const p = this.policy(queue);
    this.workers.push(
      new Worker(
        queue,
        async (job) => handler({ id: job.id ?? "", data: job.data as T, timestamp: job.timestamp }),
        {
          connection: this.connection,
          concurrency: opts.concurrency,
          ...(p.lockMs && { lockDuration: p.lockMs }),
        },
      ),
    );
  }

  async schedule(queue: string, id: string, when: Schedule, job: { name: string; data: object }) {
    const repeat =
      "cron" in when ? { pattern: when.cron, tz: when.tz } : { every: when.everyMinutes * 60_000 };
    await this.queue(queue).upsertJobScheduler(id, repeat, job);
  }

  async pending(queue: string, opts: { delayed?: boolean } = {}) {
    const states = opts.delayed
      ? (["waiting", "active", "delayed"] as const)
      : (["waiting", "active"] as const);
    const counts = await this.queue(queue).getJobCounts(...states);
    return Object.values(counts).reduce((a, b) => a + b, 0);
  }

  async close() {
    for (const w of this.workers) await w.close();
    for (const q of this.queues.values()) await q.close();
    await this.connection.quit();
  }
}

/** A stable UUID for a job id, so pg-boss refuses a second job with the same id. */
const uuidFrom = (queue: string, jobId: string): string => {
  const h = createHash("sha1").update(`${queue}:${jobId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

class PgBossBackend implements JobBackend {
  readonly driver = "postgres" as const;
  private readonly boss: PgBoss;
  private started: Promise<unknown> | undefined;
  private readonly created = new Map<string, Promise<void>>();

  constructor(
    env: Env,
    private readonly policies: Record<string, QueuePolicy>,
  ) {
    requireIntegration(env, "database");
    this.boss = new PgBoss({ connectionString: env.DATABASE_URL as string, schema: "pgboss" });
    this.boss.on("error", () => undefined);
  }

  private async ready(queue: string): Promise<PgBoss> {
    this.started ??= this.boss.start();
    await this.started;
    let c = this.created.get(queue);
    if (!c) {
      const p = this.policies[queue] ?? DEFAULT_POLICY;
      c = (async () => {
        if (await this.boss.getQueue(queue)) return;
        await this.boss.createQueue(queue, {
          retryLimit: Math.max(0, p.attempts - 1),
          ...(p.backoffMs && { retryDelay: Math.ceil(p.backoffMs / 1000), retryBackoff: true }),
          ...(p.lockMs && { expireInSeconds: Math.ceil(p.lockMs / 1000) }),
        });
      })();
      this.created.set(queue, c);
    }
    await c;
    return this.boss;
  }

  async add(queue: string, _name: string, data: object, opts: { jobId?: string } = {}) {
    const boss = await this.ready(queue);
    const id = opts.jobId ? uuidFrom(queue, opts.jobId) : undefined;
    return (await boss.send(queue, data, id ? { id } : {})) ?? id ?? "";
  }

  async work<T>(
    queue: string,
    handler: (job: JobView<T>) => Promise<unknown>,
    opts: { concurrency: number },
  ): Promise<void> {
    const boss = await this.ready(queue);
    await boss.work<T>(
      queue,
      { localConcurrency: opts.concurrency, batchSize: 1, includeMetadata: true },
      async ([job]) => {
        if (!job) return undefined;
        // includeMetadata adds createdOn; the overload with explicit generics does not type it.
        const created = (job as unknown as { createdOn?: Date }).createdOn;
        return handler({ id: job.id, data: job.data, timestamp: created?.getTime() ?? Date.now() });
      },
    );
  }

  async schedule(queue: string, id: string, when: Schedule, job: { name: string; data: object }) {
    const boss = await this.ready(queue);
    const cron =
      "cron" in when
        ? when.cron
        : when.everyMinutes < 60
          ? `*/${when.everyMinutes} * * * *`
          : `0 */${Math.round(when.everyMinutes / 60)} * * *`;
    await boss.schedule(queue, cron, job.data, {
      key: id,
      ...("cron" in when && { tz: when.tz }),
    });
  }

  async pending(queue: string, opts: { delayed?: boolean } = {}) {
    const boss = await this.ready(queue);
    // Live rows (getQueue's counters are refreshed by maintenance, so they lag).
    const now = Date.now();
    const rows = await boss.findJobs(queue, { limit: 10_000 });
    return rows.filter(
      (j) =>
        j.state === "active" ||
        ((j.state === "created" || j.state === "retry") &&
          (opts.delayed || new Date(j.startAfter).getTime() <= now)),
    ).length;
  }

  async close() {
    if (this.started) await this.boss.stop({ graceful: true });
  }
}
