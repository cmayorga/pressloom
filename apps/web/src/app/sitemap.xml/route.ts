import { LOCALES } from "@pressloom/content";
import { sitemapIndex, xmlResponse } from "@/lib/sitemap";
import { baseUrl } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Sitemap index pointing at one sitemap per language. */
export function GET() {
  return xmlResponse(
    sitemapIndex(
      baseUrl(),
      LOCALES.map((l) => `/${l}/sitemap.xml`),
      new Date(),
    ),
  );
}
