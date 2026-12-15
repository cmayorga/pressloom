import type { Redis } from "ioredis";
import { allIntegrations, queueDriver, type Env, type IntegrationReport } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import type { ModelRouter, ProfileHealth } from "@pressloom/model-router";

export type CheckStatus = "OK" | "DOWN" | "NOT_CONFIGURED";

export interface HealthReport {
  status: "OK" | "DEGRADED";
  checks: { database: CheckStatus; redis: CheckStatus };
  models: Record<string, ProfileHealth> | { error: string };
  integrations: Record<string, IntegrationReport["status"]>;
}

export interface HealthDeps {
  env: Env;
  prisma?: PrismaClient | undefined;
  redis?: Redis | undefined;
  router?: ModelRouter | undefined;
}

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([
    p,
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), ms)),
  ]);

async function check(fn: (() => Promise<unknown>) | undefined): Promise<CheckStatus> {
  if (!fn) return "NOT_CONFIGURED";
  try {
    await withTimeout(fn(), 3_000);
    return "OK";
  } catch {
    return "DOWN";
  }
}

/** Never leaks secrets: only statuses and model ids. Models are checked against the catalog (no probe). */
export async function healthReport(deps: HealthDeps): Promise<HealthReport> {
  const { prisma, redis, router } = deps;
  const [database, redisStatus, models] = await Promise.all([
    check(prisma && (() => prisma.$queryRaw`SELECT 1`)),
    check(redis && (() => redis.ping())),
    router
      ? router.health().catch((e: unknown) => ({ error: e instanceof Error ? e.message : "error" }))
      : Promise.resolve({ error: "NOT_CONFIGURED" }),
  ]);
  const integrations = Object.fromEntries(
    Object.entries(allIntegrations(deps.env)).map(([k, v]) => [k, v.status]),
  );
  // Redis only matters when the job queues run on it (QUEUE_DRIVER).
  const redisOk = queueDriver(deps.env) === "postgres" || redisStatus === "OK";
  const status = database === "OK" && redisOk && !("error" in models) ? "OK" : "DEGRADED";
  return { status, checks: { database, redis: redisStatus }, models, integrations };
}
