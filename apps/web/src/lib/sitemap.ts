import { absoluteUrl, type SitemapEntry } from "@pressloom/content";

const esc = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** urlset with xhtml:link hreflang alternates (Google's recommended sitemap form). */
export function urlset(base: string, entries: SitemapEntry[]): string {
  const urls = entries
    .map((e) => {
      const links = e.alternates
        .map(
          (a) =>
            `<xhtml:link rel="alternate" hreflang="${a.language}" href="${esc(absoluteUrl(base, a.path))}"/>`,
        )
        .join("");
      return `<url><loc>${esc(absoluteUrl(base, e.path))}</loc><lastmod>${e.lastModified.toISOString()}</lastmod>${links}</url>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls}</urlset>`;
}

export function sitemapIndex(base: string, paths: string[], now: Date): string {
  const items = paths
    .map(
      (p) =>
        `<sitemap><loc>${esc(absoluteUrl(base, p))}</loc><lastmod>${now.toISOString()}</lastmod></sitemap>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${items}</sitemapindex>`;
}

export const xmlResponse = (body: string): Response =>
  new Response(body, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=600",
    },
  });
