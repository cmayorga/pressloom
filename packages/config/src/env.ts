import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { config as loadDotenv } from "dotenv";
import { z } from "zod";

/** Empty strings in .env mean "not set". */
const optional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v))
  .optional();

/** Number with a default; an empty value in .env means "use the default". */
const numberOr = (fallback: number) =>
  z.preprocess(
    (v) => (v === undefined || (typeof v === "string" && v.trim() === "") ? fallback : v),
    z.coerce.number().positive(),
  );

/** Five-field cron expression; empty means "use the default". */
const cronOr = (fallback: string) =>
  z.preprocess(
    (v) => (v === undefined || (typeof v === "string" && v.trim() === "") ? fallback : v),
    z
      .string()
      .trim()
      .regex(/^\S+(\s+\S+){4}$/, "five-field cron expression"),
  );

const boolFlag = z
  .enum(["true", "false", ""])
  .optional()
  .transform((v) => v === "true");

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
  APP_BASE_URL: z.url().default("http://localhost:3000"),

  NEBIUS_API_KEY: optional,
  NEBIUS_BASE_URL: z.url().default("https://api.tokenfactory.nebius.com/v1"),
  NEBIUS_DEFAULT_MODEL: optional,
  NEBIUS_FAST_MODEL: optional,
  NEBIUS_REASONING_MODEL: optional,
  NEBIUS_WRITING_MODEL: optional,
  NEBIUS_MULTIMODAL_MODEL: optional,
  NEBIUS_EMBEDDING_MODEL: optional,
  NEBIUS_RERANKING_MODEL: optional,

  /** Images: RunPod public endpoint, pay per image. */
  RUNPOD_API_KEY: optional,
  RUNPOD_BASE_URL: z.url().default("https://api.runpod.ai/v2"),
  RUNPOD_IMAGE_ENDPOINT: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.string().trim().min(1).default("z-image-turbo"),
  ),
  /** USD per image, used only when RunPod does not report the cost of a job. */
  RUNPOD_IMAGE_USD_PER_IMAGE: numberOr(0.005),
  /** Upper bound of one image job (generation + storage), checked against the daily budget. */
  IMAGE_JOB_CAP_USD: numberOr(0.02),

  LANGSMITH_API_KEY: optional,
  LANGSMITH_TRACING: boolFlag,
  LANGSMITH_PROJECT: z.string().default("pressloom"),
  LANGSMITH_ENDPOINT: optional,

  /** Cost controls. The daily generator costs cents; the cap is a safety net. */
  DAILY_BUDGET_USD: numberOr(1),
  SCHEDULE_TZ: z.string().trim().min(1).default("UTC"),
  /** Daily batch of candidates for the dashboard. */
  GENERATION_CYCLE_CRON: cronOr("0 6 * * *"),
  /** Hard cap per generation batch; the batch aborts past it (BudgetGuard). */
  GENERATION_JOB_CAP_USD: numberOr(0.3),

  DATABASE_URL: optional,
  /** Separate database for integration tests; never the development one. */
  TEST_DATABASE_URL: optional,
  REDIS_URL: optional,
  /**
   * Job queues: "redis" (BullMQ, needs REDIS_URL) or "postgres" (pg-boss in DATABASE_URL, no
   * Redis). Unset: Redis when REDIS_URL is set, PostgreSQL otherwise.
   */
  QUEUE_DRIVER: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.enum(["redis", "postgres"]).optional(),
  ),

  BETTER_AUTH_SECRET: optional,
  BETTER_AUTH_URL: optional,

  R2_ACCOUNT_ID: optional,
  R2_ACCESS_KEY_ID: optional,
  R2_SECRET_ACCESS_KEY: optional,
  R2_BUCKET: optional,
  R2_PUBLIC_BASE_URL: optional,
  /**
   * Where images are stored: "r2" (default, needs the R2 variables) or "local" (files under
   * MEDIA_LOCAL_DIR on this server, served by the web at /media; one server with backups).
   */
  MEDIA_STORAGE: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.enum(["r2", "local"]).default("r2"),
  ),
  MEDIA_LOCAL_DIR: z.string().trim().min(1).default(".data/media"),

  /**
   * Ad slots, independent of the network: "off" renders nothing, "placeholder" draws
   * labelled boxes of the real size (development and design); "adsense" fills them.
   */
  ADS_MODE: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z.enum(["off", "placeholder", "adsense"]).default("off"),
  ),
  /** AdSense publisher ("ca-pub-…"). Also writes ads.txt. Needed for ADS_MODE=adsense. */
  ADSENSE_CLIENT: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
    z
      .string()
      .trim()
      .regex(/^ca-pub-\d{10,20}$/, "ca-pub- followed by digits")
      .optional(),
  ),
  /** AdSense ad unit ids per slot (created in AdSense); a slot without id stays empty. */
  ADSENSE_SLOT_IN_ARTICLE: optional,
  ADSENSE_SLOT_SIDEBAR: optional,
  ADSENSE_SLOT_FEED: optional,
  ADSENSE_SLOT_ANCHOR: optional,
  ADSENSE_SLOT_RECOMMENDED: optional,
  /** Extra ads.txt lines (other networks), separated by "|". */
  ADS_TXT_EXTRA: optional,

  /** Site owner for the legal notice (LSSI art. 10) and the privacy policy (RGPD). */
  LEGAL_OWNER_NAME: optional,
  /** Tax id: NIF/CIF, or e.g. "EIN 12-3456789" for a foreign company. */
  LEGAL_OWNER_ID: optional,
  LEGAL_ADDRESS: optional,
  LEGAL_CONTACT_EMAIL: optional,
  /** Companies only: commercial registry entry. */
  LEGAL_REGISTRY: optional,

  // --- Meta: Facebook page and Instagram ---
  /** System-user token from the business portfolio ("Generar identificador"). Secret. */
  META_ACCESS_TOKEN: optional,
  META_PAGE_ID: optional,
  /** Instagram professional account linked to the page (pnpm social:check prints it). */
  META_IG_USER_ID: optional,
  /** Graph API version, e.g. v24.0; empty uses the app's default version. */
  META_GRAPH_VERSION: z
    .string()
    .trim()
    .regex(/^v\d+\.\d+$/, "vNN.N")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  /** Which networks get a post automatically when a story is published. */
  // "none" or a comma-separated list of network keys, e.g. "facebook,instagram" ("both" = those two).
  SOCIAL_AUTOPOST: z.string().trim().min(1).default("none"),
  /** In-article slot after paragraph 2, then one every N paragraphs. */
  ADS_IN_ARTICLE_EVERY: z.coerce.number().int().min(2).max(20).default(4),

  POSTHOG_KEY: optional,
  POSTHOG_HOST: optional,
});

export type Env = z.infer<typeof envSchema>;

/** Job queue driver: QUEUE_DRIVER, or Redis when REDIS_URL is set, or PostgreSQL. */
export const queueDriver = (env: Env): "redis" | "postgres" =>
  env.QUEUE_DRIVER ?? (env.REDIS_URL ? "redis" : "postgres");

/** Walks up from `start` to the directory containing pnpm-workspace.yaml. */
export function findRepoRoot(start: string = process.cwd()): string {
  let dir = start;
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}

let cached: Env | undefined;

/**
 * Loads `.env` from the repo root (Prisma 7 and Node no longer do it for us),
 * validates it and caches the result. Real environment variables win over the file.
 */
export function loadEnv(source?: NodeJS.ProcessEnv): Env {
  if (source) return envSchema.parse(source);
  if (cached) return cached;
  loadDotenv({ path: join(findRepoRoot(), ".env"), quiet: true });
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/**
 * Environment for integration tests: same as loadEnv() but pointing DATABASE_URL at
 * TEST_DATABASE_URL, so tests can never write to the development database.
 */
export function loadTestEnv(): Env {
  const env = loadEnv();
  if (!env.TEST_DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL is required for integration tests (see .env.example)");
  }
  if (env.TEST_DATABASE_URL === env.DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL must differ from DATABASE_URL");
  }
  return { ...env, DATABASE_URL: env.TEST_DATABASE_URL };
}

/** For tests only. */
export function resetEnvCache(): void {
  cached = undefined;
}
