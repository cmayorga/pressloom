import { describe, expect, it } from "vitest";
import { DEFAULT_LOCALE, LOCALES } from "@pressloom/content";
import { preferredLocale, PROXY_LOCALES } from "../proxy";
import { alternatesFor, jsonLd } from "./seo";
import { sitemapIndex, urlset } from "./sitemap";

describe("preferredLocale", () => {
  it("matches the public languages", () => {
    expect([...PROXY_LOCALES]).toEqual([...LOCALES]);
  });

  it.each([
    [null, DEFAULT_LOCALE],
    [`${DEFAULT_LOCALE}-XX,${DEFAULT_LOCALE};q=0.9`, DEFAULT_LOCALE],
    ["xx", DEFAULT_LOCALE],
    ["xx;q=0", DEFAULT_LOCALE],
  ])("%s → %s", (header, expected) => {
    expect(preferredLocale(header)).toBe(expected);
  });
});

describe("seo", () => {
  const base = "https://news.example.com";
  it("builds canonical, hreflang and x-default", () => {
    const alt = alternatesFor(base, "es", [{ language: "es", path: "/es/vecinos/a" }]);
    expect(alt.canonical).toBe("https://news.example.com/es/vecinos/a");
    expect(alt.languages).toEqual({
      es: "https://news.example.com/es/vecinos/a",
      "x-default": "https://news.example.com/es/vecinos/a",
    });
  });

  it("escapes < in JSON-LD so content cannot close the script tag", () => {
    expect(jsonLd({ headline: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});

describe("sitemaps", () => {
  it("escapes XML and includes hreflang links", () => {
    const xml = urlset("https://news.example.com", [
      {
        path: "/es/a?x=1&y=2",
        lastModified: new Date("2026-11-12T00:00:00Z"),
        alternates: [{ language: "es", path: "/es/a?x=1&y=2" }],
      },
    ]);
    expect(xml).toContain("<loc>https://news.example.com/es/a?x=1&amp;y=2</loc>");
    expect(xml).toContain('hreflang="es"');
    expect(sitemapIndex("https://news.example.com", ["/es/sitemap.xml"], new Date())).toContain(
      "<loc>https://news.example.com/es/sitemap.xml</loc>",
    );
  });
});
