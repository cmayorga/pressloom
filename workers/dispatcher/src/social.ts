/**
 * Social posting: one post per published story and network, through the network's connector
 * (@pressloom/social). Deterministic and idempotent: the social_posts row (unique per story and
 * network) is claimed before talking to the network, so retries, double clicks and republished
 * stories never post twice. Nothing is posted for a story that is not PUBLISHED.
 */
import { absoluteUrl, articlePath } from "@pressloom/content";
import { integrationStatus, type Env } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import type { SocialJobData } from "@pressloom/jobs";
import { logger } from "@pressloom/observability";
import {
  autopostNetworks,
  GraphError,
  isPublicUrl,
  linkComment,
  type SocialConnectors,
  type SocialNetworkName,
} from "@pressloom/social";
import { DEFAULT_LANGUAGE } from "@pressloom/site";

export const SOCIAL_QUEUE = "social";
export const SOCIAL_METRICS_SCHEDULER = "social-metrics";
export const AUTOPOST_ACTOR = "system:autopost";

export interface SocialDeps {
  connectors: SocialConnectors;
  /** Downloads the post image (the public kit image of the story). */
  fetchImage?: (url: string) => Promise<Buffer>;
  now?: () => Date;
}

export type SocialJobResult =
  | { outcome: "published"; network: string; externalId: string; permalink: string | null }
  | { outcome: "skipped"; reason: string }
  | { outcome: "failed"; reason: string };

/** The public kit image networks download (apps/web /social/{lang}/{slug}/{format}.jpg). */
export const socialImageUrl = (base: string, slug: string): string =>
  absoluteUrl(base, `/social/${DEFAULT_LANGUAGE}/${slug}/portrait.jpg`);

async function defaultFetchImage(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) {
    throw new Error(`could not download the image (${res.status}) from ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/** Rate limits and the network's own outages are worth a retry; the rest needs a person. */
function retriable(err: unknown): boolean {
  if (!(err instanceof GraphError)) return true;
  if (err.status === 0 || err.status >= 500) return true;
  return [1, 2, 4, 17, 32, 341, 368, 613].includes(err.code ?? -1);
}

export async function runSocialJob(
  env: Env,
  prisma: PrismaClient,
  input: SocialJobData,
  deps: SocialDeps,
): Promise<SocialJobResult> {
  const now = deps.now ?? (() => new Date());
  const { articleId, network } = input;
  const article = await prisma.article.findFirst({
    where: { id: articleId, deletedAt: null },
    select: {
      status: true,
      section: {
        select: { translations: { where: { language: DEFAULT_LANGUAGE }, select: { slug: true } } },
      },
      translations: {
        where: { language: DEFAULT_LANGUAGE },
        select: { slug: true, socialHook: true, socialComment: true, instagramCaption: true },
      },
    },
  });
  const t = article?.translations[0];
  const sectionSlug = article?.section.translations[0]?.slug;
  if (!article || !t || !sectionSlug) return { outcome: "skipped", reason: "story not found" };
  if (article.status !== "PUBLISHED") return { outcome: "skipped", reason: "story not published" };

  const row = await prisma.socialPost.upsert({
    where: { articleId_network: { articleId, network } },
    create: { articleId, network, requestedBy: input.createdBy },
    update: {},
  });
  const fail = async (reason: string): Promise<SocialJobResult> => {
    await prisma.socialPost.update({
      where: { id: row.id },
      data: { status: "FAILED", lastError: reason.slice(0, 1000) },
    });
    return { outcome: "failed", reason };
  };

  const connector = deps.connectors[network];
  // A post can be half done (Facebook: the photo is up but the comment with the link failed).
  const commentOnly =
    Boolean(connector?.resumable) && row.externalId !== null && row.commentId === null;
  if (row.status === "PUBLISHED" && !commentOnly) {
    return { outcome: "skipped", reason: "already posted" };
  }
  // Another attempt may still be talking to the network: leave it alone for ten minutes.
  if (row.status === "PUBLISHING" && now().getTime() - row.updatedAt.getTime() < 10 * 60_000) {
    return { outcome: "skipped", reason: "another attempt is in progress" };
  }
  if (row.status === "PUBLISHING" && !input.retry) {
    return fail(
      "An earlier attempt was interrupted and it is unknown whether it was posted. Check the network and, if it is not there, press Retry.",
    );
  }

  if (!connector) return fail(`There is no connector for ${network}.`);
  const integration = integrationStatus(env, connector.integration);
  if (integration.status === "NOT_CONFIGURED") {
    return fail(
      `${connector.label} is not configured (missing ${integration.missing.join(", ")} in .env).`,
    );
  }
  const url = absoluteUrl(env.APP_BASE_URL, articlePath(DEFAULT_LANGUAGE, sectionSlug, t.slug));
  if (!isPublicUrl(url)) {
    return fail(
      `The site is not on a public domain (${env.APP_BASE_URL}): the network could not open the link or the image.`,
    );
  }
  const text = t[connector.textField];
  if (!text?.trim()) return fail(`The social kit has no ${connector.label} text.`);

  // Claim the row: only one worker talks to the network for this story.
  const { count } = await prisma.socialPost.updateMany({
    where: { id: row.id, status: row.status, updatedAt: row.updatedAt },
    data: { status: "PUBLISHING", attempts: { increment: 1 }, lastError: null },
  });
  if (count !== 1) return { outcome: "skipped", reason: "claimed by another attempt" };

  const imageUrl = socialImageUrl(env.APP_BASE_URL, t.slug);
  let externalId = row.externalId;
  try {
    const custom = t.socialComment?.trim();
    const posted = await connector.post(
      {
        url,
        text,
        comment: custom ? (custom.includes(url) ? custom : `${custom}\n${url}`) : linkComment(url),
        imageUrl,
        image: () => (deps.fetchImage ?? defaultFetchImage)(imageUrl),
      },
      {
        resume: commentOnly ? row.externalId : null,
        saved: async (id) => {
          externalId = id;
          await prisma.socialPost.update({ where: { id: row.id }, data: { externalId: id } });
        },
      },
    );
    externalId = posted.externalId;
    if (posted.commentId) {
      await prisma.socialPost.update({
        where: { id: row.id },
        data: { commentId: posted.commentId },
      });
    }
    const permalink = await connector.permalink(externalId).catch(() => null);
    await prisma.socialPost.update({
      where: { id: row.id },
      data: {
        status: "PUBLISHED",
        externalId,
        permalink: permalink ?? row.permalink,
        publishedAt: row.publishedAt ?? now(),
        lastError: null,
      },
    });
    logger.info({ articleId, network, externalId }, "social post published");
    return { outcome: "published", network, externalId, permalink };
  } catch (err) {
    const message = (err as Error).message.slice(0, 900);
    // The post exists (only the comment failed): it stays published, with the error shown.
    await prisma.socialPost.update({
      where: { id: row.id },
      data: externalId
        ? {
            status: "PUBLISHED",
            externalId,
            publishedAt: row.publishedAt ?? now(),
            lastError: `Posted, but the follow-up step (the link comment) failed: ${message}`,
          }
        : { status: "FAILED", lastError: message },
    });
    if (retriable(err)) throw err;
    return { outcome: "failed", reason: message };
  }
}

/**
 * Autopost: a story that just went PUBLISHED gets a post on the networks SOCIAL_AUTOPOST
 * names (and that are configured). Events older than six hours are ignored, so turning
 * autopost on never floods the page with old stories.
 */
export function autopostTargets(
  env: Env,
  connectors: SocialConnectors,
  event: { topic: string; payload: unknown; enqueuedAt: number },
  now: number = Date.now(),
): { articleId: string; networks: SocialNetworkName[] } | null {
  if (event.topic !== "article.status_changed") return null;
  const p = event.payload as { articleId?: unknown; to?: unknown } | null;
  if (p?.to !== "PUBLISHED" || typeof p.articleId !== "string") return null;
  if (now - event.enqueuedAt > 6 * 3600_000) return null;
  const networks = autopostNetworks(env, connectors);
  return networks.length ? { articleId: p.articleId, networks } : null;
}

/** Refreshes the counters of the posts of the last 30 days. One failure does not stop the rest. */
export async function refreshSocialMetrics(
  prisma: PrismaClient,
  connectors: SocialConnectors,
  now: Date = new Date(),
): Promise<{ updated: number; failed: number }> {
  const posts = await prisma.socialPost.findMany({
    where: {
      status: "PUBLISHED",
      externalId: { not: null },
      publishedAt: { gte: new Date(now.getTime() - 30 * 86400_000) },
    },
    select: { id: true, network: true, externalId: true },
    take: 500,
  });
  let updated = 0;
  let failed = 0;
  for (const p of posts) {
    try {
      const connector = connectors[p.network];
      if (!connector) continue;
      const metrics = await connector.metrics(p.externalId as string);
      await prisma.socialPost.update({ where: { id: p.id }, data: { metrics, metricsAt: now } });
      updated++;
    } catch (err) {
      failed++;
      logger.warn({ postId: p.id, err: (err as Error).message }, "social metrics failed");
    }
  }
  return { updated, failed };
}
