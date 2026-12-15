import { z } from "zod";
import { DEFAULT_LANGUAGE, SECTION_KEYS } from "@pressloom/site";
import type { Prisma, PrismaClient } from "@pressloom/database";
import type { Actor } from "../actor.ts";
import type { ArticleStatus } from "../types.ts";
import { EditorialError } from "./db.ts";

/**
 * Dashboard: the editor's reads and the section change. Approving, scheduling and
 * rejecting go through transitionArticle; text edits through editTranslation.
 */

/** The URL contains the section: once a story has been public its section is frozen. */
const SECTION_EDITABLE: ArticleStatus[] = ["CANDIDATE", "APPROVED", "SCHEDULED", "REJECTED"];

export const changeSectionInput = z.object({
  articleId: z.uuid(),
  sectionKey: z.enum(SECTION_KEYS as [string, ...string[]]),
});

export async function changeSection(
  prisma: PrismaClient,
  raw: z.input<typeof changeSectionInput>,
  actor: Actor,
): Promise<void> {
  if (actor.type !== "user" && actor.type !== "system") {
    throw new EditorialError("INVALID_INPUT", "only editors can move stories");
  }
  const input = changeSectionInput.parse(raw);
  await prisma.$transaction(async (tx) => {
    const article = await tx.article.findFirst({
      where: { id: input.articleId, deletedAt: null },
      select: { status: true, publishedAt: true, section: { select: { key: true } } },
    });
    if (!article) throw new EditorialError("NOT_FOUND", `article ${input.articleId} not found`);
    if (!SECTION_EDITABLE.includes(article.status) || article.publishedAt) {
      throw new EditorialError("NOT_EDITABLE", "a story that has been public keeps its section");
    }
    if (article.section.key === input.sectionKey) return;
    const section = await tx.section.findFirst({
      where: { key: input.sectionKey, active: true, deletedAt: null },
      select: { id: true },
    });
    if (!section) throw new EditorialError("NOT_FOUND", `section ${input.sectionKey} not active`);
    await tx.article.update({ where: { id: input.articleId }, data: { sectionId: section.id } });
    await tx.auditLog.create({
      data: {
        actorType: actor.type,
        actorId: actor.id,
        action: "article.section",
        entityType: "article",
        entityId: input.articleId,
        before: { section: article.section.key },
        after: { section: input.sectionKey },
      },
    });
  });
}

const listSelect = {
  id: true,
  status: true,
  humorScore: true,
  riskScore: true,
  generation: true,
  rejectionReason: true,
  scheduledAt: true,
  publishedAt: true,
  createdAt: true,
  batchId: true,
  section: {
    select: {
      key: true,
      translations: { where: { language: DEFAULT_LANGUAGE }, select: { name: true, slug: true } },
      parent: {
        select: {
          key: true,
          translations: { where: { language: DEFAULT_LANGUAGE }, select: { name: true } },
        },
      },
    },
  },
  translations: {
    where: { language: DEFAULT_LANGUAGE },
    select: { id: true, headline: true, dek: true, slug: true, revision: true },
  },
  media: {
    where: { role: "HERO", removedAt: null, asset: { deletedAt: null } },
    take: 1,
    select: { altText: true, asset: { select: { storageKey: true, width: true, height: true } } },
  },
} satisfies Prisma.ArticleSelect;

export type EditorArticleRow = Prisma.ArticleGetPayload<{ select: typeof listSelect }>;

export interface ListArticlesOptions {
  statuses?: ArticleStatus[];
  /** Free text on the headline. */
  query?: string;
  limit?: number;
  offset?: number;
}

/** Newest first. The tray is `statuses: ["CANDIDATE"]`; the history is everything else. */
export async function listArticles(
  prisma: PrismaClient,
  opts: ListArticlesOptions = {},
): Promise<{ rows: EditorArticleRow[]; total: number }> {
  const where: Prisma.ArticleWhereInput = {
    deletedAt: null,
    ...(opts.statuses?.length && { status: { in: opts.statuses } }),
    ...(opts.query?.trim() && {
      translations: { some: { headline: { contains: opts.query.trim(), mode: "insensitive" } } },
    }),
  };
  const [rows, total] = await Promise.all([
    prisma.article.findMany({
      where,
      select: listSelect,
      orderBy: { createdAt: "desc" },
      take: Math.min(opts.limit ?? 50, 200),
      skip: opts.offset ?? 0,
    }),
    prisma.article.count({ where }),
  ]);
  return { rows, total };
}

/** Counts per status, for the dashboard tabs. */
export async function countByStatus(prisma: PrismaClient): Promise<Record<ArticleStatus, number>> {
  const groups = await prisma.article.groupBy({
    by: ["status"],
    where: { deletedAt: null },
    _count: { _all: true },
  });
  const out = {
    CANDIDATE: 0,
    APPROVED: 0,
    SCHEDULED: 0,
    PUBLISHED: 0,
    UNPUBLISHED: 0,
    REJECTED: 0,
  } satisfies Record<ArticleStatus, number>;
  for (const g of groups) out[g.status] = g._count._all;
  return out;
}

const detailSelect = {
  ...listSelect,
  translations: {
    where: { language: DEFAULT_LANGUAGE },
    select: {
      id: true,
      headline: true,
      dek: true,
      body: true,
      slug: true,
      revision: true,
      seoTitle: true,
      metaDescription: true,
      keywords: true,
      socialHook: true,
      socialComment: true,
      instagramCaption: true,
      updatedAt: true,
    },
  },
  media: {
    where: { role: "HERO", asset: { deletedAt: null } },
    orderBy: { createdAt: "desc" },
    take: 6,
    select: {
      removedAt: true,
      createdAt: true,
      altText: true,
      asset: {
        select: {
          id: true,
          storageKey: true,
          width: true,
          height: true,
          model: true,
          prompt: true,
          seed: true,
        },
      },
    },
  },
  socialPosts: {
    orderBy: { network: "asc" },
    select: {
      network: true,
      status: true,
      permalink: true,
      lastError: true,
      metrics: true,
      metricsAt: true,
      publishedAt: true,
      updatedAt: true,
    },
  },
} satisfies Prisma.ArticleSelect;

export type EditorArticleDetail = Prisma.ArticleGetPayload<{ select: typeof detailSelect }> & {
  events: {
    toStatus: string;
    allowed: boolean;
    actor: string;
    reason: string | null;
    createdAt: Date;
  }[];
};

/** Everything the editor sees for one story, with its decision trail. */
export async function getArticleForEditor(
  prisma: PrismaClient,
  id: string,
): Promise<EditorArticleDetail | null> {
  const article = await prisma.article.findFirst({
    where: { id, deletedAt: null },
    select: detailSelect,
  });
  if (!article) return null;
  const events = await prisma.editorialEvent.findMany({
    where: { entityType: "article", entityId: id },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { toStatus: true, allowed: true, actor: true, reason: true, createdAt: true },
  });
  return { ...article, events };
}

/** Latest generation batches, for the "how did today's run go" line. */
export async function latestBatches(prisma: PrismaClient, take = 5) {
  return prisma.generationBatch.findMany({
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      runDate: true,
      status: true,
      requested: true,
      produced: true,
      error: true,
      createdBy: true,
      createdAt: true,
      finishedAt: true,
    },
  });
}
