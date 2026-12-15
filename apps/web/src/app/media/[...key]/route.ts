import { readLocalVariant } from "@/lib/media";

export const dynamic = "force-dynamic";

/**
 * Development only (MEDIA_STORAGE=local): serves the stored WebP variants of the
 * images. Originals are never served. In staging and production images come from R2
 * and this route answers 404. URLs are "/media" + storage key: /media/media/{asset}/...
 */
export async function GET(_req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const body = await readLocalVariant((await ctx.params).key.join("/"));
  if (!body) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
