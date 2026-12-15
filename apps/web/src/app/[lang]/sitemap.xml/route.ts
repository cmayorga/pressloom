import { homePath, isLocale, LOCALES } from "@pressloom/content";
import { legalPath } from "@/lib/legal";
import { urlset, xmlResponse } from "@/lib/sitemap";
import { baseUrl, getContent } from "@/lib/server";

export const dynamic = "force-dynamic";

const LEGAL_UPDATED = new Date("2026-12-06T00:00:00Z");

/** Per-language sitemap: home, sections and every published article, with hreflang. */
export async function GET(_req: Request, { params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) return new Response("Not found", { status: 404 });
  const entries = await getContent().sitemap(lang);
  const home = {
    path: homePath(lang),
    lastModified: entries.reduce(
      (max, e) => (e.lastModified > max ? e.lastModified : max),
      new Date(0),
    ),
    alternates: LOCALES.map((language) => ({ language, path: homePath(language) })),
  };
  // Legal pages: one per language, rarely changed.
  const legal = (["notice", "privacy", "cookies"] as const).map((doc) => ({
    path: legalPath(lang, doc),
    lastModified: LEGAL_UPDATED,
    alternates: LOCALES.map((language) => ({ language, path: legalPath(language, doc) })),
  }));
  return xmlResponse(urlset(baseUrl(), [home, ...entries, ...legal]));
}
