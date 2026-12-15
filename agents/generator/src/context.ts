import { DEFAULT_LANGUAGE, site } from "@pressloom/site";
import type { SectionSeed } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import { getActiveConfig } from "@pressloom/editorial-engine";
import type { GenerationContext } from "./graph.ts";
import type { SectionOption } from "./prompts.ts";

const DAY = 86_400_000;

const nameOf = (s: SectionSeed): string => s.names[DEFAULT_LANGUAGE]?.name ?? s.key;

/** Leaf sections of the menu (subsections, or top-level sections without children). */
export function leafSections(activeKeys?: ReadonlySet<string>): SectionOption[] {
  const out: SectionOption[] = [];
  for (const top of site.sections) {
    if (activeKeys && !activeKeys.has(top.key)) continue;
    const children = (top.children ?? []).filter((c) => !activeKeys || activeKeys.has(c.key));
    if (children.length === 0) out.push({ key: top.key, name: nameOf(top) });
    for (const c of children) out.push({ key: c.key, name: nameOf(c), parent: top.key });
  }
  return out;
}

/**
 * Everything the generator reads, gathered by deterministic code: models never query the
 * database. Recent headlines avoid repeats; the editor's rejection reasons steer the prompts.
 */
export async function loadGenerationContext(
  prisma: PrismaClient,
  now = new Date(),
): Promise<GenerationContext> {
  const [{ config }, sections, recent, rejected] = await Promise.all([
    getActiveConfig(prisma),
    prisma.section.findMany({ where: { active: true, deletedAt: null }, select: { key: true } }),
    prisma.articleTranslation.findMany({
      where: {
        language: DEFAULT_LANGUAGE,
        article: { createdAt: { gte: new Date(now.getTime() - 21 * DAY) } },
      },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { headline: true },
    }),
    prisma.article.findMany({
      where: {
        status: "REJECTED",
        rejectionReason: { not: null },
        updatedAt: { gte: new Date(now.getTime() - 30 * DAY) },
      },
      orderBy: { updatedAt: "desc" },
      take: 15,
      select: {
        rejectionReason: true,
        translations: { where: { language: DEFAULT_LANGUAGE }, select: { headline: true } },
      },
    }),
  ]);
  return {
    config,
    sections: leafSections(new Set(sections.map((s) => s.key))),
    recentHeadlines: recent.map((r) => r.headline),
    rejections: rejected.map((r) => ({
      headline: r.translations[0]?.headline ?? "(no headline)",
      reason: r.rejectionReason ?? "",
    })),
  };
}
