import type { Metadata } from "next";
import {
  absoluteUrl,
  DEFAULT_LOCALE,
  homePath,
  LOCALES,
  type ArticleAlternate,
  type Locale,
} from "@pressloom/content";

import { site } from "@pressloom/site";

/** Open Graph locale (ll_CC) from the site's Intl locale. */
export const ogLocale = (lang: Locale): string => (site.intlLocale[lang] ?? lang).replace("-", "_");

/** canonical + hreflang (x-default → the default-language edition, or the only available one). */
export function alternatesFor(
  base: string,
  lang: Locale,
  alternates: ArticleAlternate[],
): NonNullable<Metadata["alternates"]> {
  const self = alternates.find((a) => a.language === lang);
  const languages: Record<string, string> = {};
  for (const a of alternates) languages[a.language] = absoluteUrl(base, a.path);
  const xDefault = alternates.find((a) => a.language === DEFAULT_LOCALE) ?? self;
  if (xDefault) languages["x-default"] = absoluteUrl(base, xDefault.path);
  return {
    ...(self ? { canonical: absoluteUrl(base, self.path) } : {}),
    languages,
  };
}

export function homeAlternates(): ArticleAlternate[] {
  return LOCALES.map((language) => ({ language, path: homePath(language) }));
}

export function robotsFor(indexable: boolean): Metadata["robots"] {
  return indexable
    ? { index: true, follow: true, "max-image-preview": "large" }
    : { index: false, follow: false };
}

/** JSON for <script type="application/ld+json">, with "<" escaped so it cannot close the tag. */
export const jsonLd = (data: unknown): string => JSON.stringify(data).replace(/</g, "\\u003c");

/** Open Graph image (see app/og): 1200×630 JPEG with the satire band. */
export function shareImage(
  base: string,
  lang: Locale,
  target: { kind: "a" | "s"; slug: string; version?: string | undefined },
  alt: string,
) {
  const v = target.version ? `?v=${encodeURIComponent(target.version)}` : "";
  return {
    url: absoluteUrl(base, `/og/${lang}/${target.kind}/${target.slug}${v}`),
    width: 1200,
    height: 630,
    alt,
    type: "image/jpeg",
  };
}

/** The image version segment of a hero URL (…/{asset}/{version}/w1280.webp), for cache busting. */
export const heroVersion = (url: string | undefined): string | undefined =>
  url?.match(/\/([0-9a-f]{12})\/w\d+\.webp$/)?.[1];
