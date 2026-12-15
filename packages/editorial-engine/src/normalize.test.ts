import { describe, expect, it } from "vitest";
import { isValidSlug, normalizeName, normalizeUrl, slugify, urlHash } from "./normalize.ts";

describe("normalizeUrl", () => {
  it("collapses trivial variants of the same URL", () => {
    const variants = [
      "https://www.Example.com/news/story/?utm_source=x&b=2&a=1#comments",
      "http://example.com/news/story?a=1&b=2",
      "https://example.com:443/news/story/?a=1&fbclid=abc&b=2",
    ];
    const hashes = new Set(variants.map(urlHash));
    expect(hashes.size).toBe(1);
    expect(normalizeUrl(variants[0] as string)).toBe("https://example.com/news/story?a=1&b=2");
  });

  it("keeps meaningful differences", () => {
    expect(urlHash("https://example.com/a?id=1")).not.toBe(urlHash("https://example.com/a?id=2"));
  });

  it("rejects non-http protocols", () => {
    expect(() => normalizeUrl("javascript:alert(1)")).toThrow();
    expect(() => normalizeUrl("file:///etc/passwd")).toThrow();
  });
});

describe("names and slugs", () => {
  it("normalizes accents and punctuation", () => {
    expect(normalizeName("  Peñafiel, José-Ángel ")).toBe("penafiel jose angel");
  });

  it("produces valid slugs", () => {
    const s = slugify("¡Escándalo en la alfombra roja!");
    expect(s).toBe("escandalo-en-la-alfombra-roja");
    expect(isValidSlug(s)).toBe(true);
    expect(isValidSlug("Bad Slug")).toBe(false);
  });
});
