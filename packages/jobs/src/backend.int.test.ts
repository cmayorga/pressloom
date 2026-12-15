/**
 * Integration test (real Postgres): the "postgres" queue driver delivers jobs, deduplicates
 * by job id and counts what is pending. Run: pnpm --filter @pressloom/jobs test:int
 */
import { afterAll, describe, expect, it } from "vitest";
import { loadTestEnv } from "@pressloom/config";
import { createJobBackend, type JobView } from "./backend.ts";

const env = { ...loadTestEnv(), QUEUE_DRIVER: "postgres" as const, REDIS_URL: undefined };
env.DATABASE_URL = env.TEST_DATABASE_URL;
const queue = `it-${Date.now()}`;
const jobs = createJobBackend(env, {
  [queue]: { attempts: 1, keepCompleted: 10, keepFailed: 10 },
});

afterAll(async () => {
  await jobs.close();
});

describe("postgres queue driver", () => {
  it("delivers a job once and ignores a duplicate job id", async () => {
    const first = await jobs.add(queue, "x", { n: 1 }, { jobId: "same" });
    const again = await jobs.add(queue, "x", { n: 2 }, { jobId: "same" });
    expect(again).toBe(first);
    expect(await jobs.pending(queue)).toBe(1);

    const seen: JobView<{ n: number }>[] = [];
    await jobs.work<{ n: number }>(
      queue,
      async (job) => {
        seen.push(job);
      },
      { concurrency: 1 },
    );
    for (let i = 0; i < 40 && seen.length === 0; i++) await new Promise((r) => setTimeout(r, 250));
    expect(seen.map((j) => j.data)).toEqual([{ n: 1 }]);
    expect(seen[0]?.timestamp).toBeGreaterThan(0);
  }, 20_000);

  it("accepts recurring schedules", async () => {
    await expect(
      jobs.schedule(queue, "every-minute", { everyMinutes: 1 }, { name: "tick", data: {} }),
    ).resolves.toBeUndefined();
  });
});
