import type { Language } from "@pressloom/config";
import type { ArticleSnapshot, BlockedSnapshot } from "../types.ts";
import { EditorialError, type Db } from "./db.ts";

/** Everything the gates need about one article, read in the caller's transaction. */
export async function loadArticleSnapshot(db: Db, id: string): Promise<ArticleSnapshot> {
  const a = await db.article.findFirst({
    where: { id, deletedAt: null },
    include: {
      section: { select: { active: true, deletedAt: true } },
      translations: {
        select: { language: true, headline: true, slug: true, dek: true, body: true },
      },
      media: {
        where: {
          role: "HERO",
          removedAt: null,
          asset: { deletedAt: null, storageKey: { not: null } },
        },
        select: { altText: true },
      },
    },
  });
  if (!a) throw new EditorialError("NOT_FOUND", `article ${id} not found`);
  const heroLanguages = new Set<Language>();
  for (const m of a.media) {
    const alt = (m.altText ?? {}) as Partial<Record<Language, string>>;
    for (const t of a.translations) if (alt[t.language]?.trim()) heroLanguages.add(t.language);
  }
  return {
    id: a.id,
    status: a.status,
    sectionActive: a.section.active && !a.section.deletedAt,
    translations: a.translations,
    heroLanguages: [...heroLanguages],
    scheduledAt: a.scheduledAt,
  };
}

/** Active blocklist entries. */
export async function loadBlocked(db: Db, now: Date = new Date()): Promise<BlockedSnapshot[]> {
  return db.blockedEntity.findMany({
    where: { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    select: { kind: true, value: true },
  });
}
