import { site } from "@pressloom/site";
/**
 * Meta must be able to open what we send it: Instagram downloads the image from its URL and
 * readers follow the link in the comment. A local or private address would publish a broken
 * post to the real page, so posting refuses anything that is not public HTTPS.
 */
export function isPublicUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || !host.includes(".")) return false;
  if (/\.(localhost|local|test|internal|lan)$/.test(host)) return false;
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 169 && b === 254) return false;
  }
  return true;
}

/** Default first comment on Facebook: the link to the story. */
export const linkComment = (url: string): string => site.social.linkComment(url);
