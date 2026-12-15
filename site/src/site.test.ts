import { describe, expect, it } from "vitest";
import { sectionKeysOf, type SectionSeed } from "@pressloom/config";
import { site } from "./index.ts";

const flat = (nodes: readonly SectionSeed[]): SectionSeed[] =>
  nodes.flatMap((n) => [n, ...flat(n.children ?? [])]);

describe("site profile", () => {
  it("has unique section keys", () => {
    const keys = sectionKeysOf(site.sections);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("only uses URL-safe section slugs in every active language", () => {
    for (const lang of site.languages.active) {
      for (const s of flat(site.sections)) {
        expect(s.names[lang]?.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      }
    }
  });

  it("has the reader-facing strings of every active language", () => {
    for (const lang of site.languages.active) {
      expect(site.copy[lang]?.disclaimer.length).toBeGreaterThan(20);
      expect(site.copy[lang]?.aiImageLabel.length).toBeGreaterThan(3);
    }
  });

  it("produces prompts that ask for JSON", () => {
    const p = site.prompts;
    const idea = { sectionKey: flat(site.sections)[0]!.key, headline: "h", premise: "p" };
    const draft = { headline: "h", dek: "d", body: "b" };
    const content = {
      maxHeadlineChars: 140,
      minBodyChars: 600,
      maxBodyChars: 6000,
      requireDek: true,
      bannedExpressions: [],
    };
    const outputs = [
      p.ideas({ count: 3, sections: [], recentHeadlines: [], rejections: [] }),
      p.score([idea], {
        candidatesPerDay: 4,
        ideasPerRun: 15,
        maxRiskScore: 0.4,
        minHumorScore: 0.6,
      }),
      p.write(idea, undefined, content),
      p.critique(draft),
      p.revise(draft, ["x"], content),
      p.headlines(draft, 5, 120),
      p.social(draft),
    ];
    for (const out of outputs) expect(out).toMatch(/JSON/);
  });
});
