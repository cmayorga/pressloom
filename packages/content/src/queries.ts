/**
 * Public read model for the website. Server-only. It reads PUBLISHED articles only;
 * candidates, rejected and scheduled stories never reach readers.
 */
import type { Prisma, PrismaClient } from "@pressloom/database";
import { articlePath, sectionPath, type Locale } from "./paths.ts";
import type {
  ArticleAlternate,
  ArticleCard,
  HeroImage,
  HomeData,
  PublicArticle,
  SectionNode,
  SectionPage,
  SectionRef,
  SitemapEntry,
} from "./types.ts";

export interface ContentOptions {
  /** Base URL for public assets (R2 or /media in development); without it no image is rendered. */
  assetsBaseUrl?: string | undefined;
}

const published = (lang: Locale): Prisma.ArticleTranslationWhereInput => ({
  language: lang,
  article: { status: "PUBLISHED", publishedAt: { not: null }, deletedAt: null },
});

const sectionSelect = (lang: Locale) =>
  ({
    key: true,
    active: true,
    deletedAt: true,
    translations: { where: { language: lang }, select: { name: true, slug: true } },
    parent: {
      select: {
        key: true,
        active: true,
        deletedAt: true,
        translations: { where: { language: lang }, select: { name: true, slug: true } },
      },
    },
  }) satisfies Prisma.SectionSelect;

const cardInclude = (lang: Locale) =>
  ({
    article: {
      select: {
        publishedAt: true,
        section: { select: sectionSelect(lang) },
        media: {
          where: {
            role: "HERO",
            removedAt: null,
            asset: { deletedAt: null, storageKey: { not: null } },
          },
          orderBy: { position: "asc" },
          take: 1,
          select: {
            altText: true,
            asset: { select: { storageKey: true, width: true, height: true } },
          },
        },
      },
    },
  }) satisfies Prisma.ArticleTranslationInclude;

type CardRow = Prisma.ArticleTranslationGetPayload<{ include: ReturnType<typeof cardInclude> }>;
type SectionRow = CardRow["article"]["section"];

function sectionRefs(s: SectionRow): { section: SectionRef; top: SectionRef } | null {
  const t = s.translations[0];
  if (!t || !s.active || s.deletedAt) return null;
  const p = s.parent;
  const pt = p?.translations[0];
  if (p && (!pt || !p.active || p.deletedAt)) return null;
  const section: SectionRef = { key: s.key, name: t.name, slug: t.slug, parentKey: p?.key ?? null };
  const top: SectionRef =
    p && pt ? { key: p.key, name: pt.name, slug: pt.slug, parentKey: null } : section;
  return { section, top };
}

function heroImage(row: CardRow, lang: Locale, assetsBaseUrl?: string): HeroImage | null {
  const m = row.article.media[0];
  if (!m || !assetsBaseUrl || !m.asset.storageKey) return null;
  const alt = (m.altText as Partial<Record<Locale, string>> | null)?.[lang]?.trim();
  if (!alt) return null; // no localized alt text, no image (accessibility)
  return {
    url: `${assetsBaseUrl.replace(/\/$/, "")}/${m.asset.storageKey.replace(/^\//, "")}`,
    alt,
    width: m.asset.width,
    height: m.asset.height,
  };
}

/** Articles whose section is inactive have no canonical URL and are skipped. */
function toCard(row: CardRow, lang: Locale, opts: ContentOptions): ArticleCard | null {
  const refs = sectionRefs(row.article.section);
  if (!refs || !row.article.publishedAt) return null;
  return {
    articleId: row.articleId,
    language: lang,
    headline: row.headline,
    dek: row.dek,
    slug: row.slug,
    path: articlePath(lang, refs.section.slug, row.slug),
    publishedAt: row.article.publishedAt,
    section: refs.section,
    topSection: refs.top,
    hero: heroImage(row, lang, opts.assetsBaseUrl),
  };
}

const compact = <T>(xs: (T | null)[]): T[] => xs.filter((x): x is T => x !== null);

/** Matches articles in a section or any of its subsections. */
const inSection = (sectionId: string): Prisma.ArticleTranslationWhereInput => ({
  article: { OR: [{ sectionId }, { section: { parentId: sectionId } }] },
});

export class ContentRepository {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly opts: ContentOptions = {},
  ) {}

  private async cards(
    lang: Locale,
    where: Prisma.ArticleTranslationWhereInput,
    take: number,
    skip = 0,
  ): Promise<ArticleCard[]> {
    const rows = await this.prisma.articleTranslation.findMany({
      where: { AND: [published(lang), where] },
      orderBy: [{ article: { publishedAt: "desc" } }, { id: "asc" }],
      take,
      skip,
      include: cardInclude(lang),
    });
    return compact(rows.map((r) => toCard(r, lang, this.opts)));
  }

  /** Menu: active top-level sections with their active subsections, in order. */
  async sectionTree(lang: Locale): Promise<SectionNode[]> {
    const rows = await this.prisma.section.findMany({
      where: { active: true, deletedAt: null, parentId: null },
      orderBy: { position: "asc" },
      select: {
        id: true,
        key: true,
        translations: { where: { language: lang }, select: { name: true, slug: true } },
        children: {
          where: { active: true, deletedAt: null },
          orderBy: { position: "asc" },
          select: {
            key: true,
            translations: { where: { language: lang }, select: { name: true, slug: true } },
          },
        },
      },
    });
    return compact(
      rows.map((s) => {
        const t = s.translations[0];
        if (!t) return null;
        return {
          key: s.key,
          name: t.name,
          slug: t.slug,
          parentKey: null,
          children: compact(
            s.children.map((c) => {
              const ct = c.translations[0];
              return ct ? { key: c.key, name: ct.name, slug: ct.slug, parentKey: s.key } : null;
            }),
          ),
        };
      }),
    );
  }

  async home(lang: Locale): Promise<HomeData> {
    const top = await this.cards(lang, {}, 17);
    const [lead, ...rest] = top;
    const featured = rest.slice(0, 4);
    const latest = rest.slice(4);
    const shown = new Set(top.map((c) => c.articleId));
    const rails: HomeData["rails"] = [];
    const sections = await this.prisma.section.findMany({
      where: { active: true, deletedAt: null, parentId: null },
      orderBy: { position: "asc" },
      select: {
        id: true,
        key: true,
        translations: { where: { language: lang }, select: { name: true, slug: true } },
      },
    });
    for (const s of sections) {
      const t = s.translations[0];
      if (!t) continue;
      const articles = (await this.cards(lang, inSection(s.id), 6))
        .filter((a) => !shown.has(a.articleId))
        .slice(0, 3);
      if (articles.length > 0) {
        rails.push({
          section: { key: s.key, name: t.name, slug: t.slug, parentKey: null },
          articles,
        });
      }
    }
    return { lead: lead ?? null, featured, latest, rails };
  }

  async sectionPage(
    lang: Locale,
    slug: string,
    page = 1,
    pageSize = 12,
  ): Promise<SectionPage | null> {
    const t = await this.prisma.sectionTranslation.findUnique({
      where: { language_slug: { language: lang, slug } },
      include: {
        section: {
          include: {
            translations: { select: { language: true, slug: true } },
            parent: { select: sectionSelect(lang) },
            children: {
              where: { active: true, deletedAt: null },
              orderBy: { position: "asc" },
              select: {
                key: true,
                translations: { where: { language: lang }, select: { name: true, slug: true } },
              },
            },
          },
        },
      },
    });
    if (!t || !t.section.active || t.section.deletedAt) return null;
    const s = t.section;
    const p = s.parent;
    const pt = p?.translations[0];
    if (p && (!pt || !p.active || p.deletedAt)) return null;
    const where = inSection(s.id);
    const total = await this.prisma.articleTranslation.count({
      where: { AND: [published(lang), where] },
    });
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(Math.max(1, Math.floor(page)), totalPages);
    return {
      section: {
        key: s.key,
        name: t.name,
        slug: t.slug,
        parentKey: p?.key ?? null,
        description: t.description,
      },
      parent: p && pt ? { key: p.key, name: pt.name, slug: pt.slug, parentKey: null } : null,
      children: compact(
        s.children.map((c) => {
          const ct = c.translations[0];
          return ct ? { key: c.key, name: ct.name, slug: ct.slug, parentKey: s.key } : null;
        }),
      ),
      alternates: s.translations.map((x) => ({
        language: x.language,
        path: sectionPath(x.language, x.slug),
      })),
      articles: await this.cards(lang, where, pageSize, (safePage - 1) * pageSize),
      page: safePage,
      totalPages,
    };
  }

  async article(lang: Locale, slug: string): Promise<PublicArticle | null> {
    const row = await this.prisma.articleTranslation.findFirst({
      where: { AND: [published(lang), { slug }] },
      include: cardInclude(lang),
    });
    if (!row) return null;
    const card = toCard(row, lang, this.opts);
    if (!card) return null;

    const others = await this.prisma.articleTranslation.findMany({
      where: { articleId: row.articleId, language: { not: lang } },
      include: cardInclude(lang),
    });
    const alternates: ArticleAlternate[] = [
      { language: lang, path: card.path },
      ...compact(
        others.map((o) => {
          const c = toCard(o, o.language, this.opts);
          return c ? { language: o.language, path: c.path } : null;
        }),
      ),
    ];

    const related = await this.cards(
      lang,
      {
        articleId: { not: row.articleId },
        article: {
          OR: [
            { section: { key: card.topSection.key } },
            { section: { parent: { key: card.topSection.key } } },
          ],
        },
      },
      4,
    );

    return {
      ...card,
      seoTitle: row.seoTitle,
      metaDescription: row.metaDescription,
      ogTitle: row.ogTitle,
      ogDescription: row.ogDescription,
      keywords: row.keywords,
      updatedAt: row.updatedAt,
      body: row.body,
      alternates,
      related,
    };
  }

  /** Every active section and published article of a language, with hreflang alternates. */
  async sitemap(lang: Locale): Promise<SitemapEntry[]> {
    const entries: SitemapEntry[] = [];
    const sections = await this.prisma.section.findMany({
      where: { active: true, deletedAt: null },
      select: { updatedAt: true, translations: { select: { language: true, slug: true } } },
    });
    for (const s of sections) {
      const own = s.translations.find((t) => t.language === lang);
      if (!own) continue;
      entries.push({
        path: sectionPath(lang, own.slug),
        lastModified: s.updatedAt,
        alternates: s.translations.map((t) => ({
          language: t.language,
          path: sectionPath(t.language, t.slug),
        })),
      });
    }
    const rows = await this.prisma.articleTranslation.findMany({
      where: published(lang),
      orderBy: { article: { publishedAt: "desc" } },
      take: 50_000,
      include: cardInclude(lang),
    });
    for (const r of rows) {
      const card = toCard(r, lang, this.opts);
      if (!card) continue;
      entries.push({
        path: card.path,
        lastModified: r.updatedAt,
        alternates: [{ language: lang, path: card.path }],
      });
    }
    return entries;
  }
}
