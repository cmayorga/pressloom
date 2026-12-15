import { z } from "zod";
import { LANGUAGES, type Language } from "@pressloom/config";
import { SECTION_KEYS } from "@pressloom/site";
import type { Prisma, PrismaClient } from "@pressloom/database";
import { actorToString, type Actor } from "../actor.ts";
import { candidateGates } from "../gates.ts";
import { slugify } from "../normalize.ts";
import type { ArticleStatus, GateResult } from "../types.ts";
import { getActiveConfig } from "./config.ts";
import { EditorialError, enqueueOutbox, type Db } from "./db.ts";
import { loadBlocked } from "./snapshots.ts";

const score = z.number().min(0).max(1);

const translationInput = z.object({
  language: z.enum(LANGUAGES),
  headline: z.string().trim().min(1).max(200),
  dek: z.string().trim().max(400).optional(),
  body: z.string().trim().min(1).max(20_000),
  seoTitle: z.string().trim().max(120).optional(),
  metaDescription: z.string().trim().max(200).optional(),
  ogTitle: z.string().trim().max(120).optional(),
  ogDescription: z.string().trim().max(200).optional(),
  keywords: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
  /** Social kit drafts. An empty string clears the field. */
  socialHook: z.string().trim().max(1500).optional(),
  socialComment: z.string().trim().max(500).optional(),
  instagramCaption: z.string().trim().max(2200).optional(),
});

/** What the generator (or an editor) hands over to put a story in the daily tray. */
export const createCandidateInput = z.object({
  sectionKey: z.enum(SECTION_KEYS as [string, ...string[]]),
  batchId: z.uuid().optional(),
  humorScore: score.optional(),
  riskScore: score.optional(),
  /** Model, prompt version, original idea... free-form, never shown to readers. */
  generation: z.record(z.string(), z.unknown()).optional(),
  translation: translationInput,
});
export type CreateCandidateInput = z.infer<typeof createCandidateInput>;

export type CreateCandidateOutcome =
  { ok: true; articleId: string; slug: string } | { ok: false; gates: GateResult[] };

/** A slug free in this language: the base, or the base with -2, -3... */
async function uniqueSlug(
  db: Db,
  language: Language,
  base: string,
  exceptId?: string,
): Promise<string> {
  const root = base || "noticia";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? root : `${root.slice(0, 85)}-${n}`;
    const taken = await db.articleTranslation.findFirst({
      where: { language, slug, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (!taken) return slug;
  }
}

/**
 * Saves a new CANDIDATE. Candidate gates (length, banned expressions, blocklist) run first:
 * a story that fails them is returned with the reasons and never stored, so the generator
 * can retry. Models may create candidates; only editors approve them (ARTICLE_MACHINE).
 */
export async function createCandidate(
  prisma: PrismaClient,
  raw: CreateCandidateInput,
  actor: Actor,
): Promise<CreateCandidateOutcome> {
  const input = createCandidateInput.parse(raw);
  return prisma.$transaction(async (tx) => {
    const { config } = await getActiveConfig(tx);
    const section = await tx.section.findFirst({
      where: { key: input.sectionKey, active: true, deletedAt: null },
      select: { id: true },
    });
    if (!section) throw new EditorialError("NOT_FOUND", `section ${input.sectionKey} not active`);
    const t = input.translation;
    const slug = await uniqueSlug(tx, t.language, slugify(t.headline));
    const gates = candidateGates(
      {
        id: "new",
        status: "CANDIDATE",
        sectionActive: true,
        translations: [
          { language: t.language, headline: t.headline, slug, dek: t.dek ?? null, body: t.body },
        ],
        heroLanguages: [],
        scheduledAt: null,
      },
      config,
      await loadBlocked(tx),
    );
    if (!gates.every((g) => g.passed)) return { ok: false, gates };

    const article = await tx.article.create({
      data: {
        sectionId: section.id,
        ...(input.batchId ? { batchId: input.batchId } : {}),
        ...(input.humorScore !== undefined ? { humorScore: input.humorScore } : {}),
        ...(input.riskScore !== undefined ? { riskScore: input.riskScore } : {}),
        ...(input.generation ? { generation: input.generation as Prisma.InputJsonObject } : {}),
        translations: {
          create: {
            language: t.language,
            headline: t.headline,
            slug,
            dek: t.dek ?? null,
            body: t.body,
            seoTitle: t.seoTitle ?? null,
            metaDescription: t.metaDescription ?? null,
            ogTitle: t.ogTitle ?? null,
            ogDescription: t.ogDescription ?? null,
            keywords: t.keywords ?? [],
            socialHook: t.socialHook || null,
            socialComment: t.socialComment || null,
            instagramCaption: t.instagramCaption || null,
          },
        },
      },
      select: { id: true },
    });
    await enqueueOutbox(tx, "article.candidate_created", {
      articleId: article.id,
      batchId: input.batchId ?? null,
      actor: actorToString(actor),
    });
    return { ok: true, articleId: article.id, slug };
  });
}

export const editTranslationInput = z.object({
  articleId: z.uuid(),
  language: z.enum(LANGUAGES),
  /** Optimistic concurrency: the revision the editor started from. */
  expectedRevision: z.number().int().min(1),
  patch: translationInput.omit({ language: true }).partial(),
});
export type EditTranslationInput = z.infer<typeof editTranslationInput>;

const EDITABLE: ArticleStatus[] = [
  "CANDIDATE",
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
  "UNPUBLISHED",
];

/**
 * An editor's change from the dashboard. Keeps the previous text as a revision. The slug
 * follows the headline only while the story was never published (links must not break).
 */
export async function editTranslation(
  prisma: PrismaClient,
  raw: EditTranslationInput,
  actor: Actor,
): Promise<{ revision: number; slug: string }> {
  if (actor.type !== "user" && actor.type !== "system") {
    throw new EditorialError("INVALID_INPUT", "only editors can edit stories");
  }
  const input = editTranslationInput.parse(raw);
  return prisma.$transaction(async (tx) => {
    const t = await tx.articleTranslation.findFirst({
      where: { articleId: input.articleId, language: input.language, article: { deletedAt: null } },
      include: { article: { select: { status: true, publishedAt: true } } },
    });
    if (!t)
      throw new EditorialError(
        "NOT_FOUND",
        `article ${input.articleId} has no ${input.language} text`,
      );
    if (!EDITABLE.includes(t.article.status)) {
      throw new EditorialError("NOT_EDITABLE", `article is ${t.article.status}`);
    }
    if (t.revision !== input.expectedRevision) {
      throw new EditorialError(
        "CONCURRENT_MODIFICATION",
        `revision is ${t.revision}, expected ${input.expectedRevision}`,
      );
    }
    // Drop keys the editor did not send (exactOptionalPropertyTypes).
    const p = Object.fromEntries(
      Object.entries(input.patch).filter(([, v]) => v !== undefined),
    ) as { [K in keyof typeof input.patch]-?: Exclude<(typeof input.patch)[K], undefined> };
    const slug =
      p.headline && !t.article.publishedAt
        ? await uniqueSlug(tx, t.language, slugify(p.headline), t.id)
        : t.slug;
    await tx.articleRevision.create({
      data: {
        translationId: t.id,
        revision: t.revision,
        snapshot: {
          headline: t.headline,
          slug: t.slug,
          dek: t.dek,
          body: t.body,
          seoTitle: t.seoTitle,
          metaDescription: t.metaDescription,
          ogTitle: t.ogTitle,
          ogDescription: t.ogDescription,
          keywords: t.keywords,
          socialHook: t.socialHook,
          socialComment: t.socialComment,
          instagramCaption: t.instagramCaption,
        },
        createdBy: actorToString(actor),
      },
    });
    const revision = t.revision + 1;
    // An emptied social draft is stored as "none", not as an empty string.
    const social = Object.fromEntries(
      (["socialHook", "socialComment", "instagramCaption"] as const)
        .filter((k) => p[k] !== undefined)
        .map((k) => [k, p[k] || null]),
    );
    await tx.articleTranslation.update({
      where: { id: t.id },
      data: { ...p, ...social, slug, revision },
    });
    await tx.auditLog.create({
      data: {
        actorType: actor.type,
        actorId: actor.id,
        action: "article.edit",
        entityType: "article",
        entityId: input.articleId,
        before: { revision: t.revision },
        after: { revision, fields: Object.keys(p) },
      },
    });
    return { revision, slug };
  });
}
