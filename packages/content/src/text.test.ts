import { describe, expect, it } from "vitest";
import { paragraphs } from "./text.ts";
import { articlePath, DEFAULT_LOCALE, isLocale, sectionPath } from "./paths.ts";

describe("paragraphs", () => {
  it("splits on blank lines and joins soft breaks", () => {
    expect(paragraphs("Uno\nsigue\r\n\r\nDos\n\n\n  ")).toEqual(["Uno sigue", "Dos"]);
  });

  it("keeps HTML as literal text (rendering escapes it)", () => {
    expect(paragraphs("<script>x</script>")).toEqual(["<script>x</script>"]);
  });
});

describe("paths", () => {
  it("validates locales and builds section and article paths", () => {
    expect(isLocale(DEFAULT_LOCALE)).toBe(true);
    expect(isLocale("xx")).toBe(false);
    expect(sectionPath("en", "crime")).toBe("/en/crime");
    expect(articlePath("en", "neighbours", "x")).toBe("/en/neighbours/x");
  });
});
