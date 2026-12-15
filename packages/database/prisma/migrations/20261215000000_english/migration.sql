-- Opens English as a platform language (a site chooses its active languages in site/).
ALTER TYPE "Language" ADD VALUE IF NOT EXISTS 'en';

-- Legal pages have language-neutral routes (/{lang}/legal-notice, /{lang}/privacy); a site
-- gives them localized segments in site/. Keep in sync with RESERVED_SEGMENTS.
ALTER TABLE "section_translations" DROP CONSTRAINT "section_translations_slug_not_reserved";
ALTER TABLE "section_translations"
  ADD CONSTRAINT "section_translations_slug_not_reserved"
  CHECK ("slug" NOT IN ('admin', 'api', 'media', 'sitemap.xml', 'buscar', 'legal-notice', 'privacy', 'aviso-legal', 'privacidad', 'cookies', 'quienes-somos', 'etiqueta'));
