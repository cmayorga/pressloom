/**
 * Dispatcher worker: relays the transactional outbox to the job queues, runs the daily
 * generation batch (GENERATION_CYCLE_CRON in SCHEDULE_TZ) and then one hero image per new
 * candidate, publishes scheduled stories every minute and posts published stories on the
 * social networks, refreshing their metrics every six hours. Queues run on Redis (BullMQ)
 * or on PostgreSQL (pg-boss), see QUEUE_DRIVER.
 * Usage: pnpm --filter @pressloom/worker-dispatcher workers
 */
import { loadEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import {
  createJobs,
  generationJobInput,
  imageJobInput,
  QUEUES,
  socialJobInput,
  type JobView,
} from "@pressloom/jobs";
import { logger } from "@pressloom/observability";
import { createMetaPublisher, metaConnectors } from "@pressloom/social";
import { DAILY_BUDGET_REASON } from "./budget.ts";
import { DAILY_GENERATION_SCHEDULER, runGenerationJob } from "./generation.ts";
import { runImageJob } from "./images.ts";
import { DOMAIN_EVENTS_QUEUE, relayOutboxBatch, type EventQueue } from "./outbox.ts";
import { publishDueArticles, PUBLISHER_SCHEDULER } from "./publisher.ts";
import {
  autopostTargets,
  refreshSocialMetrics,
  runSocialJob,
  SOCIAL_METRICS_SCHEDULER,
} from "./social.ts";

const env = loadEnv();
const prisma = getPrisma(env);
const jobs = createJobs(env);

/** Runs a handler and logs its outcome; a throw is a failed attempt for the queue. */
const logged =
  <T>(what: string, run: (job: JobView<T>) => Promise<unknown>) =>
  async (job: JobView<T>) => {
    try {
      const result = await run(job);
      logger.info({ jobId: job.id, result }, `${what} done`);
      return result;
    } catch (err) {
      logger.error({ jobId: job.id, err: (err as Error).message }, `${what} failed`);
      throw err;
    }
  };

// Outbox relay: drains committed domain events every second (one batch in flight at a time).
const domainEvents: EventQueue = {
  add: (name, data, opts) => jobs.add(DOMAIN_EVENTS_QUEUE, name, data as object, opts),
};
let relaying = false;
const relayTimer = setInterval(() => {
  if (relaying) return;
  relaying = true;
  relayOutboxBatch(prisma, domainEvents)
    .then((r) => {
      if (r.enqueued || r.failed) logger.info(r, "outbox relayed");
    })
    .catch((err: unknown) => logger.error({ err: (err as Error).message }, "outbox relay failed"))
    .finally(() => {
      relaying = false;
    });
}, 1000);

// Daily generation: one recurring job; one batch at a time, no retries (a failed batch is
// visible in the dashboard and "another batch" re-runs it by hand).
await jobs.schedule(
  QUEUES.generation,
  DAILY_GENERATION_SCHEDULER,
  { cron: env.GENERATION_CYCLE_CRON, tz: env.SCHEDULE_TZ },
  { name: "daily-generation", data: { createdBy: "system:scheduler" } },
);
await jobs.work(
  QUEUES.generation,
  logged("generation job", async (job) => {
    try {
      const result = await runGenerationJob(env, prisma, {
        ...generationJobInput.parse(job.data),
        jobId: job.id,
      });
      if (!result.skipped) {
        // Hero images: one job per new story; the job id makes it idempotent.
        for (const r of result.results) {
          if (!r.ok) continue;
          await jobs.add(
            QUEUES.images,
            "hero-image",
            { articleId: r.articleId, createdBy: "worker:generation" },
            { jobId: `hero-${r.articleId}` },
          );
        }
      }
      return result;
    } catch (err) {
      const message = (err as Error).message;
      if (message.startsWith(DAILY_BUDGET_REASON))
        logger.warn({ reason: message }, "generation refused");
      throw err;
    }
  }),
  { concurrency: 1 },
);

// Hero images: a couple of retries (image queues can time out); the job itself skips
// stories that already have a hero.
await jobs.work(
  QUEUES.images,
  logged("image job", async (job) =>
    runImageJob(env, prisma, { ...imageJobInput.parse(job.data), jobId: job.id }),
  ),
  { concurrency: 2 },
);

// Publisher: every minute, publishes the SCHEDULED stories that are due (gates re-checked).
await jobs.schedule(
  QUEUES.publisher,
  PUBLISHER_SCHEDULER,
  { everyMinutes: 1 },
  { name: PUBLISHER_SCHEDULER, data: {} },
);
await jobs.work(
  QUEUES.publisher,
  logged("publisher run", async () => publishDueArticles(prisma)),
  { concurrency: 1 },
);

// Social posts: one job per story and network; the social_posts row prevents doubles.
// New networks: add a connector to this registry (see @pressloom/social).
const connectors = metaConnectors(createMetaPublisher(env));
await jobs.work(
  QUEUES.social,
  logged("social job", async (job) =>
    runSocialJob(env, prisma, socialJobInput.parse(job.data), { connectors }),
  ),
  { concurrency: 1 },
);

// Domain events (outbox): a story that just went PUBLISHED is posted per SOCIAL_AUTOPOST.
await jobs.work<{ topic: string; payload: unknown }>(
  DOMAIN_EVENTS_QUEUE,
  logged("domain event", async (job) => {
    const target = autopostTargets(env, connectors, { ...job.data, enqueuedAt: job.timestamp });
    if (!target) return { autopost: false };
    for (const network of target.networks) {
      await jobs.add(
        QUEUES.social,
        "social-post",
        { articleId: target.articleId, network, createdBy: "system:autopost" },
        { jobId: `social-${network}-${target.articleId}` },
      );
    }
    return { autopost: target.networks };
  }),
  { concurrency: 4 },
);

// Metrics of the last 30 days of posts, every six hours (only when Meta is configured).
await jobs.schedule(
  QUEUES.socialMetrics,
  SOCIAL_METRICS_SCHEDULER,
  { everyMinutes: 6 * 60 },
  { name: SOCIAL_METRICS_SCHEDULER, data: {} },
);
await jobs.work(
  QUEUES.socialMetrics,
  logged("social metrics", async () =>
    env.META_ACCESS_TOKEN ? refreshSocialMetrics(prisma, connectors) : { skipped: true },
  ),
  { concurrency: 1 },
);

logger.info(
  {
    queues: jobs.driver,
    autopost: env.SOCIAL_AUTOPOST,
    generationCron: env.GENERATION_CYCLE_CRON,
    tz: env.SCHEDULE_TZ,
  },
  "dispatcher worker started",
);

const shutdown = async (signal: string) => {
  logger.info({ signal }, "shutting down");
  clearInterval(relayTimer);
  await jobs.close();
  await disconnectPrisma();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
