import { z } from "zod";
import { LANGUAGES } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import type { Actor } from "../actor.ts";
import type { ArticleStatus } from "../types.ts";
import { EditorialError } from "./db.ts";

/** A stored image ready to be attached as the hero of a story. */
export const setHeroImageInput = z.object({
  articleId: z.uuid(),
  asset: z.object({
    /** Chosen before storing: the storage keys contain it (media/{id}/...). */
    id: z.uuid(),
    origin: z.enum(["GENERATED", "UPLOADED"]),
    provider: z.string().trim().min(1).max(40),
    model: z.string().trim().max(200).optional(),
    prompt: z.string().trim().max(4000).optional(),
    seed: z.number().int().nonnegative().optional(),
    storageKey: z.string().min(1).max(300),
    storedKeys: z.array(z.string().min(1).max(300)).min(1).max(20),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    mimeType: z.string().trim().min(1).max(60),
  }),
  /** Alt text per language; every story language needs one (image gate). */
  altText: z.partialRecord(z.enum(LANGUAGES), z.string().trim().min(3).max(300)),
});
export type SetHeroImageInput = z.input<typeof setHeroImageInput>;

/**
 * States where an editor can change the hero: the same as the text, so a published story
 * can get or change its photo (the public page picks it up on its next revalidation).
 */
const IMAGE_EDITABLE: ArticleStatus[] = [
  "CANDIDATE",
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
  "UNPUBLISHED",
  "REJECTED",
];

/**
 * Makes an image the story's hero. The previous hero is detached (kept, so an editor can go
 * back to it), never deleted. Models never call this: the image worker and editors do.
 */
export async function setHeroImage(
  prisma: PrismaClient,
  raw: SetHeroImageInput,
  actor: Actor,
): Promise<{ assetId: string; replaced: string[] }> {
  if (actor.type === "agent") {
    throw new EditorialError("INVALID_INPUT", "models cannot attach images");
  }
  const input = setHeroImageInput.parse(raw);
  return prisma.$transaction(async (tx) => {
    const article = await tx.article.findFirst({
      where: { id: input.articleId, deletedAt: null },
      select: { status: true },
    });
    if (!article) throw new EditorialError("NOT_FOUND", `article ${input.articleId} not found`);
    if (!IMAGE_EDITABLE.includes(article.status)) {
      throw new EditorialError("NOT_EDITABLE", `article is ${article.status}`);
    }
    const { seed, model, prompt, ...asset } = input.asset;
    await tx.mediaAsset.create({
      data: {
        ...asset,
        model: model ?? null,
        prompt: prompt ?? null,
        seed: seed === undefined ? null : BigInt(seed),
      },
    });
    const previous = await tx.articleMedia.findMany({
      where: { articleId: input.articleId, role: "HERO", removedAt: null },
      select: { id: true, assetId: true },
    });
    if (previous.length) {
      await tx.articleMedia.updateMany({
        where: { id: { in: previous.map((p) => p.id) } },
        data: { removedAt: new Date() },
      });
    }
    await tx.articleMedia.create({
      data: {
        articleId: input.articleId,
        assetId: asset.id,
        role: "HERO",
        position: 0,
        altText: input.altText,
      },
    });
    const replaced = previous.map((p) => p.assetId);
    await tx.auditLog.create({
      data: {
        actorType: actor.type,
        actorId: actor.id,
        action: "article.hero_image",
        entityType: "article",
        entityId: input.articleId,
        before: { assets: replaced },
        after: { asset: asset.id, provider: asset.provider, model: model ?? null },
      },
    });
    return { assetId: asset.id, replaced };
  });
}
