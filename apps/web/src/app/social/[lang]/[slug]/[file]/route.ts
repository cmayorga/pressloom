import { isLocale } from "@pressloom/content";
import { isKitFormat, renderKitImage } from "@/lib/admin/kit";
import { heroBytes } from "@/lib/media";
import { getContent } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * Social kit image of a PUBLISHED story, public: /social/{lang}/{slug}/{portrait|square|story}.jpg.
 * Instagram downloads its post image from a URL, and the worker fetches the Facebook
 * one from here too. Drafts never resolve: content.article() only returns published stories.
 */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ lang: string; slug: string; file: string }> },
) {
  const { lang, slug, file } = await ctx.params;
  const format = file.replace(/\.jpg$/, "");
  if (!isLocale(lang) || !file.endsWith(".jpg") || !isKitFormat(format)) {
    return new Response("Not found", { status: 404 });
  }
  const article = await getContent().article(lang, slug);
  if (!article) return new Response("Not found", { status: 404 });
  const photo = article.hero ? await heroBytes(article.hero.url) : null;
  const image = await renderKitImage(format, {
    headline: article.headline,
    section: article.section.name,
    photo,
  });
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
