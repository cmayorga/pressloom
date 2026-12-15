import { createHash } from "node:crypto";

/** Query parameters that only track campaigns; they never change the resource. */
const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|igshid$|ref$|ref_src$|s$)/i;

/**
 * Canonical form of a URL for deduplication: https, lowercase host without "www.",
 * no fragment, no tracking parameters, sorted query, no trailing slash.
 */
export function normalizeUrl(input: string): string {
  const url = new URL(input.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Unsupported URL protocol: ${url.protocol}`);
  }
  url.protocol = "https:";
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  url.hash = "";
  url.port = "";
  const params = [...url.searchParams.entries()]
    .filter(([k]) => !TRACKING_PARAMS.test(k))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = new URLSearchParams(params).toString();
  let out = url.toString();
  if (out.endsWith("/") && url.pathname !== "/") out = out.slice(0, -1);
  return out.replace(/\/\?/, "?").replace(/\/$/, "");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export const urlHash = (url: string): string => sha256(normalizeUrl(url));

export function domainOf(url: string): string {
  return new URL(normalizeUrl(url)).hostname;
}

/** Lowercase, accent-free, single-spaced: used for names, topics and blocklist matching. */
export function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(value: string, maxLength = 90): string {
  return normalizeName(value).replace(/\s+/g, "-").slice(0, maxLength).replace(/-+$/, "");
}

export const isValidSlug = (slug: string): boolean => SLUG_RE.test(slug) && slug.length <= 120;
