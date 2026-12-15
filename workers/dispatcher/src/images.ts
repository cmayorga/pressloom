import { randomUUID } from "node:crypto";
import type { Env } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import { parseActor, setHeroImage, type Actor } from "@pressloom/editorial-engine";
import { QUEUES } from "@pressloom/jobs";
import { storageFromEnv, storeGeneratedImage } from "@pressloom/media";
import { ImageGenerator, type UsageSink } from "@pressloom/model-router";
import { logger, withRunContext } from "@pressloom/observability";
import { decideDailyBudget, spentTodayUsd, DailyBudgetExceededError } from "./budget.ts";
import { PrismaUsageSink } from "./usage-sink.ts";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";

export const IMAGES_QUEUE = QUEUES.images;

/**
 * House style of every hero image, appended to the generator's scene description. It lives
 * in the site profile, not in the model's prompt, so every image looks like the same
 * newspaper whatever the model writes.
 */
export const IMAGE_STYLE = site.images.style;

export const crimePhotoPrompt = (scene: string): string =>
  `${IMAGE_STYLE} Scene: ${scene.trim().replace(/\s+/g, " ")}`;

export interface ImageJobInput {
  articleId: string;
  /** "<type>:<id>" of whoever asked: "worker:generation", "user:<id>"... */
  createdBy: string;
  /** Replace an existing hero ("regenerate image"). Without it a story with one is skipped. */
  force?: boolean | undefined;
  /** Overrides the generator's scene description (an editor's own prompt). */
  scene?: string | undefined;
  seed?: number | undefined;
  jobId?: string;
}

export type ImageJobResult =
  | { skipped: true; reason: string }
  | { skipped: false; assetId: string; storageKey: string; costUsd: number; seed: number };

interface ArticleForImage {
  status: string;
  generation: unknown;
  translations: { language: string; headline: string }[];
  media: { id: string }[];
}

/** Alt text in the site's default language: the generator's, or a plain one from the headline. */
export function altTextFor(generation: unknown, headline: string): string {
  const fromModel = (generation as { imageAlt?: unknown } | null)?.imageAlt;
  if (typeof fromModel === "string" && fromModel.trim().length >= 3) return fromModel.trim();
  const base = `${site.copy[DEFAULT_LANGUAGE]?.imageAltPrefix ?? site.name}: ${headline}`;
  return base.length > 300 ? `${base.slice(0, 297)}…` : base;
}

export interface ImageJobDeps {
  generator?: Pick<ImageGenerator, "status" | "generate">;
  sink?: UsageSink;
}

/**
 * One hero image for one story: generate (RunPod), watermark, store, attach. Idempotent: a
 * story that already has a hero is skipped unless forced. Only starts if its cap fits in
 * today's model budget; never touches a published story.
 */
export async function runImageJob(
  env: Env,
  prisma: PrismaClient,
  input: ImageJobInput,
  deps: ImageJobDeps = {},
): Promise<ImageJobResult> {
  const article: ArticleForImage | null = await prisma.article.findFirst({
    where: { id: input.articleId, deletedAt: null },
    select: {
      status: true,
      generation: true,
      translations: { select: { language: true, headline: true } },
      media: { where: { role: "HERO", removedAt: null }, select: { id: true } },
    },
  });
  if (!article) return { skipped: true, reason: "article not found" };
  if (article.media.length && !input.force) return { skipped: true, reason: "already has a hero" };
  const scene =
    input.scene ?? (article.generation as { imagePrompt?: unknown } | null)?.imagePrompt;
  if (typeof scene !== "string" || scene.trim().length < 10) {
    return { skipped: true, reason: "no image prompt" };
  }
  const tr = article.translations.find((t) => t.language === DEFAULT_LANGUAGE);
  if (!tr) return { skipped: true, reason: `no ${DEFAULT_LANGUAGE} text` };

  const generator =
    deps.generator ?? new ImageGenerator(env, { sink: deps.sink ?? new PrismaUsageSink(prisma) });
  if (generator.status() === "NOT_CONFIGURED") {
    return { skipped: true, reason: "runpod NOT_CONFIGURED (RUNPOD_API_KEY)" };
  }
  const storage = storageFromEnv(env);
  if (storage.status === "NOT_CONFIGURED") {
    return { skipped: true, reason: `media storage NOT_CONFIGURED (${storage.reason})` };
  }
  const decision = decideDailyBudget(
    await spentTodayUsd(prisma),
    env.DAILY_BUDGET_USD,
    env.IMAGE_JOB_CAP_USD,
  );
  if (!decision.allowed) throw new DailyBudgetExceededError(decision.reason);

  return withRunContext(
    {
      workflow: "hero-image",
      articleId: input.articleId,
      ...(input.jobId && { jobId: input.jobId }),
    },
    async () => {
      const prompt = crimePhotoPrompt(scene);
      const image = await generator.generate({
        prompt,
        aspect: "landscape",
        ...(input.seed !== undefined && { seed: input.seed }),
      });
      const stored = await storeGeneratedImage(storage.storage, image.bytes, {
        assetId: randomUUID(),
      });
      try {
        await setHeroImage(
          prisma,
          {
            articleId: input.articleId,
            asset: {
              id: stored.assetId,
              origin: "GENERATED",
              provider: image.provider,
              model: image.model,
              prompt,
              seed: image.seed,
              storageKey: stored.storageKey,
              storedKeys: stored.storedKeys,
              sha256: stored.sha256,
              width: stored.width,
              height: stored.height,
              mimeType: stored.mimeType,
            },
            altText: { [DEFAULT_LANGUAGE]: altTextFor(article.generation, tr.headline) },
          },
          imageActor(input.createdBy),
        );
      } catch (e) {
        // Not attached (story edited or published meanwhile): do not leave orphan files.
        await Promise.allSettled(stored.storedKeys.map((k) => storage.storage.delete(k)));
        throw e;
      }
      logger.info(
        { articleId: input.articleId, assetId: stored.assetId, costUsd: image.costUsd },
        "hero image attached",
      );
      return {
        skipped: false,
        assetId: stored.assetId,
        storageKey: stored.storageKey,
        costUsd: image.costUsd,
        seed: image.seed,
      };
    },
  );
}

/** Editors keep their identity in the audit log; everything else is the images worker. */
function imageActor(createdBy: string): Actor {
  try {
    const actor = parseActor(createdBy);
    if (actor.type === "user") return actor;
  } catch {
    // fall through
  }
  return { type: "worker", id: "images" };
}
