import type { Env } from "./env.ts";

export type IntegrationStatus = "CONFIGURED" | "NOT_CONFIGURED";

export type IntegrationName =
  | "nebius"
  | "runpod"
  | "langsmith"
  | "database"
  | "redis"
  | "auth"
  | "r2"
  | "posthog"
  | "facebook"
  | "instagram";

/** Variables each integration needs before it may be used. */
export const integrationRequirements: Record<IntegrationName, readonly (keyof Env)[]> = {
  nebius: ["NEBIUS_API_KEY"],
  runpod: ["RUNPOD_API_KEY"],
  langsmith: ["LANGSMITH_API_KEY"],
  database: ["DATABASE_URL"],
  redis: ["REDIS_URL"],
  auth: ["BETTER_AUTH_SECRET", "BETTER_AUTH_URL"],
  r2: ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"],
  posthog: ["POSTHOG_KEY", "POSTHOG_HOST"],
  facebook: ["META_ACCESS_TOKEN", "META_PAGE_ID"],
  instagram: ["META_ACCESS_TOKEN", "META_PAGE_ID", "META_IG_USER_ID"],
};

export interface IntegrationReport {
  status: IntegrationStatus;
  missing: (keyof Env)[];
}

export function integrationStatus(env: Env, name: IntegrationName): IntegrationReport {
  const missing = integrationRequirements[name].filter((k) => env[k] === undefined);
  return { status: missing.length === 0 ? "CONFIGURED" : "NOT_CONFIGURED", missing };
}

export function allIntegrations(env: Env): Record<IntegrationName, IntegrationReport> {
  const names = Object.keys(integrationRequirements) as IntegrationName[];
  return Object.fromEntries(names.map((n) => [n, integrationStatus(env, n)])) as Record<
    IntegrationName,
    IntegrationReport
  >;
}

export class NotConfiguredError extends Error {
  constructor(
    readonly integration: IntegrationName,
    readonly missing: readonly string[],
  ) {
    super(`${integration} is NOT_CONFIGURED (missing: ${missing.join(", ")})`);
    this.name = "NotConfiguredError";
  }
}

export function requireIntegration(env: Env, name: IntegrationName): void {
  const report = integrationStatus(env, name);
  if (report.status === "NOT_CONFIGURED") throw new NotConfiguredError(name, report.missing);
}
