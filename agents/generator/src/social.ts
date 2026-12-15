import { z } from "zod";
import { invokeJson, type ChatLike } from "./json.ts";
import { site } from "@pressloom/site";
import { EDITORIAL_SYSTEM } from "./prompts.ts";

export const socialCopySchema = z.object({
  facebook: z.string().trim().min(40).max(1500),
  instagram: z.string().trim().min(40).max(2200),
});

export interface SocialCopy {
  /** Facebook hook post: the start of the story, cut at the best moment. No link. */
  socialHook: string;
  /** Instagram caption, ending with "enlace en la bio". */
  instagramCaption: string;
}

const URL_RE = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
const BIO_LINE = site.social.instagramBioLine;

/** The first comment with the link: no model needed. */
export const defaultLinkComment = (url: string): string => site.social.linkComment(url);

/** Removes links (Facebook punishes them in the post) and tidies blank lines. */
function tidy(text: string): string {
  return text
    .replace(URL_RE, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Social kit drafts (generator step 6 and the dashboard's "Escribir con IA"). The editor
 * edits them; nothing here posts anything.
 */
export async function writeSocialCopy(
  model: ChatLike,
  story: { headline: string; dek?: string | null; body: string; hint?: string },
  opts: { signal?: AbortSignal } = {},
): Promise<SocialCopy> {
  const user = site.prompts.social(story);
  const reply = await invokeJson(model, EDITORIAL_SYSTEM, user, socialCopySchema, {
    ...(opts.signal && { signal: opts.signal }),
  });
  // Instagram has no "first comment" trick: drop any line that points there.
  const instagram = tidy(
    reply.instagram
      .split("\n")
      .filter((l) => !site.social.instagramDropLine.test(l) && l.trim() !== "👇")
      .join("\n"),
  );
  const [text, tags] = splitHashtags(instagram);
  return {
    socialHook: tidy(reply.facebook),
    instagramCaption: [text, BIO_LINE, tags].filter(Boolean).join("\n\n"),
  };
}

/** Separates a trailing hashtag line so the bio line sits between text and tags. */
function splitHashtags(text: string): [string, string] {
  const lines = text.split("\n");
  const last = lines.at(-1)?.trim() ?? "";
  if (/^(#[\p{L}\p{N}_]+\s*)+$/u.test(last)) {
    return [lines.slice(0, -1).join("\n").trim(), last];
  }
  return [text, ""];
}
