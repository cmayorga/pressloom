import { z } from "zod";
import { renderShareImage } from "@pressloom/media";
import { getEditor, getPrismaClient } from "@/lib/admin/server";
import { isKitFormat, renderKitImage } from "@/lib/admin/kit";
import { heroBytes } from "@/lib/media";
import { mediaBaseUrl } from "@/lib/server";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";

export const dynamic = "force-dynamic";

/**
 * Social kit images, editors only: /admin/kit/{articleId}/{square|portrait|story|facebook}.
 * Downloads by default; ?view=1 shows it inline (previews in the panel).
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; format: string }> }) {
  if (!(await getEditor())) return new Response("Unauthorized", { status: 401 });
  const { id, format } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !(format === "facebook" || isKitFormat(format))) {
    return new Response("Not found", { status: 404 });
  }
  const article = await getPrismaClient().article.findFirst({
    where: { id, deletedAt: null },
    select: {
      section: {
        select: { translations: { where: { language: DEFAULT_LANGUAGE }, select: { name: true } } },
      },
      translations: {
        where: { language: DEFAULT_LANGUAGE },
        select: { headline: true, slug: true },
      },
      media: {
        where: { role: "HERO", removedAt: null, asset: { deletedAt: null } },
        take: 1,
        select: { asset: { select: { storageKey: true } } },
      },
    },
  });
  const t = article?.translations[0];
  if (!article || !t) return new Response("Not found", { status: 404 });
  const key = article.media[0]?.asset.storageKey;
  const base = mediaBaseUrl();
  const photo = key && base ? await heroBytes(`${base.replace(/\/$/, "")}/${key}`) : null;
  const section = article.section.translations[0]?.name ?? "";

  const image =
    format === "facebook"
      ? await renderShareImage(photo, { label: section })
      : await renderKitImage(format, { headline: t.headline, section, photo });

  const inline = new URL(req.url).searchParams.has("view");
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${site.id}-${t.slug.slice(0, 60)}-${format}.jpg"`,
    },
  });
}
