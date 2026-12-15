import { NextResponse, type NextRequest } from "next/server";

import { DEFAULT_LANGUAGE, site, SITE_LANGUAGES } from "@pressloom/site";

/** Languages the site publishes in (site/: languages). */
export const PROXY_LOCALES = SITE_LANGUAGES;
type ProxyLocale = (typeof PROXY_LOCALES)[number];
const DEFAULT: ProxyLocale = DEFAULT_LANGUAGE;

/** Internal route of each legal page; the site may give it another segment per language. */
const LEGAL_ROUTES = { notice: "legal-notice", privacy: "privacy", cookies: "cookies" } as const;

/** "/es/privacidad" → "/es/privacy" for every localized legal segment that differs. */
export function legalRewrite(pathname: string): string | null {
  const m = /^\/([a-z]{2})\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  const slugs = site.legalSlugs[m[1] as ProxyLocale];
  if (!slugs) return null;
  for (const [doc, route] of Object.entries(LEGAL_ROUTES)) {
    const slug = slugs[doc as keyof typeof LEGAL_ROUTES];
    if (slug === m[2] && slug !== route) return `/${m[1]}/${route}`;
  }
  return null;
}

/** Picks a public language from Accept-Language (q-weighted); the site's default otherwise. */
export function preferredLocale(header: string | null): ProxyLocale {
  if (!header) return DEFAULT;
  const ranked = header
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { lang: tag.toLowerCase().split("-")[0] ?? "", q: q ? Number(q.slice(2)) || 0 : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const { lang, q } of ranked) {
    if (q > 0 && (PROXY_LOCALES as readonly string[]).includes(lang)) return lang as ProxyLocale;
  }
  return DEFAULT;
}

/**
 * - Host variants (www.) → permanent redirect to the canonical host.
 * - "/" → temporary redirect to the reader's edition (/es). The root itself is the
 *   hreflang x-default, so search engines see it as the language selector.
 */
export function proxy(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  const host = request.headers.get("host") ?? "";
  if (host.startsWith("www.")) {
    url.host = host.slice(4);
    url.port = "";
    return NextResponse.redirect(url, 308);
  }
  if (url.pathname === "/") {
    url.pathname = `/${preferredLocale(request.headers.get("accept-language"))}`;
    const res = NextResponse.redirect(url, 307);
    res.headers.set("Vary", "Accept-Language");
    return res;
  }
  const legal = legalRewrite(url.pathname);
  if (legal) {
    url.pathname = legal;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/|api/|media/|favicon|icon|robots.txt|sitemap.xml).*)"],
};
