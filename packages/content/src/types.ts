import type { Locale } from "./paths.ts";

export interface SectionRef {
  key: string;
  name: string;
  slug: string;
  /** Null for top-level sections. */
  parentKey: string | null;
}

/** A top-level section with its subsections: one entry of the menu. */
export interface SectionNode extends SectionRef {
  children: SectionRef[];
}

/** Stored hero image with alt text in the page language. */
export interface HeroImage {
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
}

export interface ArticleCard {
  articleId: string;
  language: Locale;
  headline: string;
  dek: string | null;
  slug: string;
  path: string;
  publishedAt: Date;
  /** The article's own section (often a subsection). */
  section: SectionRef;
  /** Its top-level section (the section itself when it has no parent). */
  topSection: SectionRef;
  hero: HeroImage | null;
}

export interface ArticleAlternate {
  language: Locale;
  path: string;
}

export interface PublicArticle extends ArticleCard {
  seoTitle: string | null;
  metaDescription: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  keywords: string[];
  updatedAt: Date;
  /** Plain text; paragraphs separated by blank lines. Rendered escaped, never as HTML. */
  body: string;
  alternates: ArticleAlternate[];
  related: ArticleCard[];
}

export interface HomeData {
  lead: ArticleCard | null;
  featured: ArticleCard[];
  latest: ArticleCard[];
  rails: { section: SectionRef; articles: ArticleCard[] }[];
}

export interface SectionPage {
  section: SectionRef & { description: string | null };
  parent: SectionRef | null;
  /** Subsections (for a top-level section) or siblings' parent menu. */
  children: SectionRef[];
  alternates: ArticleAlternate[];
  articles: ArticleCard[];
  page: number;
  totalPages: number;
}

export interface SitemapEntry {
  path: string;
  lastModified: Date;
  alternates: ArticleAlternate[];
}
