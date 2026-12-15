import { isLocale } from "@pressloom/content";
import { renderShareImage } from "@pressloom/media";
import { heroBytes } from "@/lib/media";
import { getContent } from "@/lib/server";

export const dynamic = "force-dynamic";

const HOME = "portada";

/**
 * Share previews (Facebook, WhatsApp, X), 1200×630 JPEG:
 *   /og/{lang}/a/{articleSlug}   the story's photo with the brand band
 *   /og/{lang}/s/{sectionSlug}   typographic card for a section; /og/{lang}/s/portada for home
 * Pages link them with ?v= so a new photo gets a new URL.
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ lang: string; kind: string; slug: string }> },
) {
  const { lang, kind, slug } = await ctx.params;
  if (!isLocale(lang)) return new Response("Not found", { status: 404 });
  const content = getContent();
  let image: Buffer;
  if (kind === "a") {
    const article = await content.article(lang, slug);
    if (!article) return new Response("Not found", { status: 404 });
    const hero = article.hero ? await heroBytes(article.hero.url) : null;
    image = await renderShareImage(hero, { label: article.section.name });
  } else if (kind === "s") {
    const section = slug === HOME ? null : await content.sectionPage(lang, slug, 1);
    if (slug !== HOME && !section) return new Response("Not found", { status: 404 });
    image = await renderShareImage(null, section ? { label: section.section.name } : {});
  } else {
    return new Response("Not found", { status: 404 });
  }
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
