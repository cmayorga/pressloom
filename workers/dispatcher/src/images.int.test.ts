/**
 * Integration test (real Postgres, local disk storage, fake image model): a candidate gets a
 * watermarked hero, is skipped the second time, and a forced run replaces the hero.
 *
 * Run: pnpm --filter @pressloom/worker-dispatcher test:int   (needs `pnpm services:up` and .env)
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadTestEnv, type Env } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { createCandidate } from "@pressloom/editorial-engine";
import { MemoryUsageSink, type ImageRequest } from "@pressloom/model-router";
import { runImageJob, IMAGE_STYLE, type ImageJobDeps } from "./images.ts";
import { leafKeysOf } from "@pressloom/config";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";

const LEAF = leafKeysOf(site.sections);

sharp.cache(false); // Windows: a cached file handle blocks removing the temp dir
const base = loadTestEnv();
const prisma = getPrisma(base);
const tag = `img-it-${Date.now()}`;
let dir = "";
let articleId = "";

// The parsed env is overridden directly (re-parsing it would choke on already-parsed values).
const env = (over: Partial<Env> = {}): Env => ({
  ...base,
  MEDIA_STORAGE: "local",
  MEDIA_LOCAL_DIR: dir,
  APP_ENV: "development",
  NODE_ENV: "development",
  RUNPOD_API_KEY: "test",
  ...over,
});

/** Stand-in for RunPod: a grey 1280×720 JPEG; remembers the prompts it was given. */
function fakeGenerator(prompts: string[]): NonNullable<ImageJobDeps["generator"]> {
  return {
    status: () => "CONFIGURED",
    generate: async (req: ImageRequest) => {
      prompts.push(req.prompt);
      const bytes = await sharp({
        create: { width: 1280, height: 720, channels: 3, background: "#888" },
      })
        .jpeg()
        .toBuffer();
      return {
        bytes,
        contentType: "image/jpeg",
        provider: "runpod" as const,
        model: "z-image-turbo",
        prompt: req.prompt,
        aspect: "landscape" as const,
        seed: req.seed ?? 123,
        costUsd: 0.005,
        latencyMs: 1,
      };
    },
  };
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "pressloom-img-"));
  const created = await createCandidate(
    prisma,
    {
      sectionKey: LEAF[0]!,
      translation: {
        language: DEFAULT_LANGUAGE,
        headline: `Man ${tag} reports his hen for trading on the stock market`,
        dek: "Police are looking into the hen's trades.",
        body: "A man reports that his hen trades on the stock market. ".repeat(20),
      },
      generation: {
        imagePrompt: "A hen sitting at a stock exchange desk in a village bar.",
        imageAlt: "A hen in front of a stock market screen in a city bar.",
      },
    },
    { type: "agent", id: "generator" },
  );
  if (!created.ok) throw new Error("candidate rejected");
  articleId = created.articleId;
});

afterAll(async () => {
  const assets = await prisma.articleMedia.findMany({
    where: { articleId },
    select: { assetId: true },
  });
  await prisma.article.deleteMany({ where: { id: articleId } });
  await prisma.mediaAsset.deleteMany({ where: { id: { in: assets.map((a) => a.assetId) } } });
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await disconnectPrisma();
});

describe("hero image job", () => {
  it("generates, watermarks, stores and attaches the hero; then skips", async () => {
    const prompts: string[] = [];
    const deps = { generator: fakeGenerator(prompts), sink: new MemoryUsageSink() };
    const r = await runImageJob(env(), prisma, { articleId, createdBy: "worker:generation" }, deps);
    if (r.skipped) throw new Error(r.reason);
    expect(prompts[0]).toContain(IMAGE_STYLE);
    expect(prompts[0]).toContain("A hen sitting at a stock exchange desk");

    const hero = await prisma.articleMedia.findFirstOrThrow({
      where: { articleId, role: "HERO", removedAt: null },
      include: { asset: true },
    });
    expect(hero.altText).toEqual({
      [DEFAULT_LANGUAGE]: "A hen in front of a stock market screen in a city bar.",
    });
    expect(hero.asset).toMatchObject({
      origin: "GENERATED",
      provider: "runpod",
      model: "z-image-turbo",
      width: 1280,
      height: 720,
      mimeType: "image/webp",
      storageKey: r.storageKey,
    });
    const file = await sharp(join(dir, ...r.storageKey.split("/"))).metadata();
    expect(file).toMatchObject({ format: "webp", width: 1280 });

    const again = await runImageJob(env(), prisma, { articleId, createdBy: "worker:x" }, deps);
    expect(again).toEqual({ skipped: true, reason: "already has a hero" });
    expect(prompts).toHaveLength(1);
  });

  it("replaces the hero when forced, keeping the old asset detached", async () => {
    const deps = { generator: fakeGenerator([]), sink: new MemoryUsageSink() };
    const r = await runImageJob(
      env(),
      prisma,
      { articleId, createdBy: "user:it-editor", force: true, scene: "A hen in court." },
      deps,
    );
    if (r.skipped) throw new Error(r.reason);
    const rows = await prisma.articleMedia.findMany({ where: { articleId, role: "HERO" } });
    expect(rows).toHaveLength(2);
    expect(rows.filter((m) => m.removedAt === null).map((m) => m.assetId)).toEqual([r.assetId]);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: articleId, action: "article.hero_image", actorType: "user" },
    });
    expect(audit.actorId).toBe("it-editor");
  });

  it("skips without calling out when RunPod or storage are not configured", async () => {
    const prompts: string[] = [];
    const notConfigured = {
      generator: { ...fakeGenerator(prompts), status: () => "NOT_CONFIGURED" as const },
    };
    const r = await runImageJob(
      env(),
      prisma,
      { articleId, createdBy: "worker:x", force: true },
      notConfigured,
    );
    expect(r).toMatchObject({ skipped: true, reason: expect.stringMatching(/NOT_CONFIGURED/) });
    const r2 = await runImageJob(
      env({ MEDIA_STORAGE: "r2", R2_BUCKET: undefined }),
      prisma,
      { articleId, createdBy: "worker:x", force: true },
      { generator: fakeGenerator(prompts) },
    );
    expect(r2).toMatchObject({ skipped: true, reason: expect.stringMatching(/storage/) });
    expect(prompts).toEqual([]);
  });
});
