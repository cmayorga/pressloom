/**
 * Transactional outbox relay: moves committed domain events from
 * `outbox_events` to the `domain-events` BullMQ queue. At-least-once: the BullMQ job id
 * is the event id, so a crash between enqueue and marking ENQUEUED cannot duplicate jobs.
 */
import type { PrismaClient } from "@pressloom/database";

export const DOMAIN_EVENTS_QUEUE = "domain-events";

/** Destination queue for a topic: each worker owns its queue, so jobs are never stolen. */
export function queueNameFor(_topic: string): string {
  return DOMAIN_EVENTS_QUEUE;
}

export interface EventQueue {
  add(name: string, data: unknown, opts: { jobId: string }): Promise<unknown>;
}

export interface RelayOptions {
  batchSize: number;
  maxAttempts: number;
  /** Base backoff; doubles per attempt. */
  backoffMs: number;
}

export const defaultRelayOptions: RelayOptions = {
  batchSize: 100,
  maxAttempts: 10,
  backoffMs: 1000,
};

export interface RelayResult {
  enqueued: number;
  failed: number;
}

interface Row {
  id: string;
  topic: string;
  payload: unknown;
  attempts: number;
}

export type QueueRouter = (topic: string) => EventQueue;

export async function relayOutboxBatch(
  prisma: PrismaClient,
  queues: EventQueue | QueueRouter,
  opts: RelayOptions = defaultRelayOptions,
): Promise<RelayResult> {
  return prisma.$transaction(async (tx) => {
    // SKIP LOCKED lets several relay instances run without contending for the same rows.
    // available_at is written with the app clock (Prisma fills @default(now()) client-side),
    // so compare with the app clock too: DB now() can lag behind by a few hundred ms.
    const rows = await tx.$queryRaw<Row[]>`
      SELECT id, topic, payload, attempts FROM outbox_events
      WHERE status = 'PENDING' AND available_at <= ${new Date()}
      ORDER BY created_at
      LIMIT ${opts.batchSize}
      FOR UPDATE SKIP LOCKED`;
    let enqueued = 0;
    let failed = 0;
    for (const row of rows) {
      try {
        const queue = typeof queues === "function" ? queues(row.topic) : queues;
        await queue.add(
          row.topic,
          { eventId: row.id, topic: row.topic, payload: row.payload },
          { jobId: row.id },
        );
        await tx.outboxEvent.update({
          where: { id: row.id },
          data: { status: "ENQUEUED", enqueuedAt: new Date(), attempts: row.attempts + 1 },
        });
        enqueued++;
      } catch (err) {
        const attempts = row.attempts + 1;
        await tx.outboxEvent.update({
          where: { id: row.id },
          data: {
            attempts,
            lastError: (err as Error).message.slice(0, 1000),
            status: attempts >= opts.maxAttempts ? "FAILED" : "PENDING",
            availableAt: new Date(Date.now() + opts.backoffMs * 2 ** (attempts - 1)),
          },
        });
        failed++;
      }
    }
    return { enqueued, failed };
  });
}
