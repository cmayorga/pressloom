/** Public URL scheme. Every link, canonical, hreflang and sitemap entry is built here. */
import type { Language } from "@pressloom/config";
import { DEFAULT_LANGUAGE, SITE_LANGUAGES } from "@pressloom/site";

/** Languages this site publishes in (site/: languages.active). */
export const LOCALES: readonly Language[] = SITE_LANGUAGES;
export type Locale = Language;
export const DEFAULT_LOCALE: Locale = DEFAULT_LANGUAGE;

export const isLocale = (value: string): value is Locale =>
  (LOCALES as readonly string[]).includes(value);

/**
 * Second path segments taken by fixed routes; a section slug can never use them.
 * Enforced by the section_translations_slug_not_reserved CHECK constraint.
 */
export const RESERVED_SEGMENTS = [
  "admin",
  "api",
  "media",
  "sitemap.xml",
  "buscar",
  "legal-notice",
  "privacy",
  "aviso-legal",
  "privacidad",
  "cookies",
  "quienes-somos",
  "etiqueta",
] as const;

export const homePath = (lang: Locale): string => `/${lang}`;
/** Sections and subsections share one namespace: /{lang}/{slug}. */
export const sectionPath = (lang: Locale, sectionSlug: string): string => `/${lang}/${sectionSlug}`;
/** Articles live under their own (sub)section's localized slug. */
export const articlePath = (lang: Locale, sectionSlug: string, slug: string): string =>
  `/${lang}/${sectionSlug}/${slug}`;

export const absoluteUrl = (baseUrl: string, path: string): string =>
  `${baseUrl.replace(/\/$/, "")}${path}`;
