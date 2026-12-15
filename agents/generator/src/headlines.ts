import { z } from "zod";
import { invokeJson, type ChatLike } from "./json.ts";
import { site } from "@pressloom/site";
import { EDITORIAL_SYSTEM } from "./prompts.ts";

export const headlineSuggestionsSchema = z.object({
  headlines: z.array(z.string().trim().min(10).max(200)).min(1).max(8),
});

/**
 * Alternative headlines for the dashboard ("regenerar el titular"). Suggestions only: the
 * editor picks one and saves it through editTranslation, so nothing is stored here.
 */
export async function suggestHeadlines(
  model: ChatLike,
  story: { headline: string; dek?: string | null; body: string; hint?: string },
  opts: { count?: number; maxChars?: number; signal?: AbortSignal } = {},
): Promise<string[]> {
  const count = opts.count ?? 5;
  const maxChars = opts.maxChars ?? 120;
  const user = site.prompts.headlines(story, count, maxChars);
  const reply = await invokeJson(model, EDITORIAL_SYSTEM, user, headlineSuggestionsSchema, {
    ...(opts.signal && { signal: opts.signal }),
  });
  const current = story.headline.trim().toLowerCase();
  return [
    ...new Set(
      reply.headlines.map((h) =>
        h
          .trim()
          .replace(/^(["«])([^"«»]*)(["»])$/, "$2")
          .trim(),
      ),
    ),
  ]
    .filter((h) => h.toLowerCase() !== current && h.length <= 200)
    .slice(0, count);
}
