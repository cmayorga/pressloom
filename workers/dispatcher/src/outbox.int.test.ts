import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadTestEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma, type PrismaClient } from "@pressloom/database";
import { relayOutboxBatch, type EventQueue } from "./outbox.ts";

let prisma: PrismaClient;

beforeAll(async () => {
  prisma = getPrisma(loadTestEnv());
  await prisma.outboxEvent.deleteMany({});
});
afterAll(async () => {
  await prisma.outboxEvent.deleteMany({});
  await disconnectPrisma();
});

class FakeQueue implements EventQueue {
  jobs = new Map<string, { name: string; data: unknown }>();
  failFor = new Set<string>();
  async add(name: string, data: unknown, opts: { jobId: string }): Promise<void> {
    if (this.failFor.has(name)) throw new Error("redis down");
    // BullMQ semantics: an existing job id is a no-op.
    if (!this.jobs.has(opts.jobId)) this.jobs.set(opts.jobId, { name, data });
  }
}

describe("outbox relay", () => {
  it("enqueues pending events once, with the event id as job id", async () => {
    const a = await prisma.outboxEvent.create({
      data: { topic: "story.created", payload: { storyId: "s" } },
    });
    const q = new FakeQueue();
    expect(await relayOutboxBatch(prisma, q)).toEqual({ enqueued: 1, failed: 0 });
    expect(q.jobs.get(a.id)?.name).toBe("story.created");
    expect(await relayOutboxBatch(prisma, q)).toEqual({ enqueued: 0, failed: 0 });
    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: a.id } });
    expect(row.status).toBe("ENQUEUED");
  });

  it("backs off on failure and marks FAILED after max attempts", async () => {
    const e = await prisma.outboxEvent.create({ data: { topic: "broken.topic", payload: {} } });
    const q = new FakeQueue();
    q.failFor.add("broken.topic");
    const opts = { batchSize: 10, maxAttempts: 2, backoffMs: 0 };
    expect(await relayOutboxBatch(prisma, q, opts)).toEqual({ enqueued: 0, failed: 1 });
    let row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: e.id } });
    expect(row).toMatchObject({ status: "PENDING", attempts: 1, lastError: "redis down" });
    await relayOutboxBatch(prisma, q, opts);
    row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: e.id } });
    expect(row.status).toBe("FAILED");
  });

  it("two concurrent relays never take the same row", async () => {
    await prisma.outboxEvent.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({ topic: "t", payload: { i } })),
    });
    const seen: string[] = [];
    const q: EventQueue = {
      add: async (_n, _d, { jobId }) => {
        seen.push(jobId);
        await new Promise((r) => setTimeout(r, 5));
      },
    };
    const opts = { batchSize: 10, maxAttempts: 3, backoffMs: 0 };
    const [r1, r2] = await Promise.all([
      relayOutboxBatch(prisma, q, opts),
      relayOutboxBatch(prisma, q, opts),
    ]);
    expect(r1.enqueued + r2.enqueued).toBe(20);
    expect(new Set(seen).size).toBe(seen.length);
  });
});
