import { describe, expect, it } from "vitest";
import { article, config, longBody } from "./fixtures.ts";
import {
  blocklistGate,
  containsPhrase,
  contentGate,
  imageGate,
  languageGate,
  publishableGates,
  scheduleGate,
  toneGate,
} from "./gates.ts";

const es = (over: Record<string, unknown>) => {
  const base = article().translations[0]!;
  return article({ translations: [{ ...base, ...over }] });
};

describe("containsPhrase", () => {
  it("matches whole phrases ignoring accents and case", () => {
    expect(containsPhrase("Habló JOSÉ García ayer", "jose garcia")).toBe(true);
    expect(containsPhrase("Una banana gigante", "ana")).toBe(false);
    expect(containsPhrase("algo", "")).toBe(false);
  });
});

describe("contentGate", () => {
  it("passes a well-formed story", () => {
    expect(contentGate(article(), config()).passed).toBe(true);
  });

  it("rejects short bodies, long headlines, missing dek and bad slugs", () => {
    expect(contentGate(es({ body: "Corto." }), config()).reasons[0]).toMatch(/minimum 600/);
    expect(contentGate(es({ headline: "x".repeat(141) }), config()).passed).toBe(false);
    expect(contentGate(es({ dek: null }), config()).reasons[0]).toMatch(/dek/);
    expect(
      contentGate(
        es({ dek: null }),
        config((c) => (c.content.requireDek = false)),
      ).passed,
    ).toBe(true);
    expect(contentGate(es({ slug: "Mal Slug" }), config()).passed).toBe(false);
    expect(contentGate(es({ body: longBody().repeat(20) }), config()).reasons[0]).toMatch(
      /maximum 6000/,
    );
  });
});

describe("languageGate", () => {
  it("requires every active language", () => {
    expect(languageGate(article(), config()).passed).toBe(true);
    expect(languageGate(article({ translations: [] }), config()).reasons).toEqual([
      "the es text is missing",
    ]);
  });
});

describe("toneGate and blocklistGate", () => {
  it("blocks banned expressions and real people", () => {
    const text = es({ body: `${longBody()} Lo confirmó Pedro Pérez en rueda de prensa.` });
    expect(
      toneGate(
        text,
        config((c) => (c.content.bannedExpressions = ["rueda de prensa"])),
      ).passed,
    ).toBe(false);
    expect(blocklistGate(text, [{ kind: "PERSON", value: "pedro perez" }]).reasons[0]).toMatch(
      /blocked person "pedro perez"/,
    );
    expect(blocklistGate(text, [{ kind: "TERM", value: "fútbol" }]).passed).toBe(true);
  });
});

describe("imageGate", () => {
  it("only applies when images are REQUIRED", () => {
    expect(imageGate(article(), config()).passed).toBe(true);
    const required = config((c) => (c.images.policy = "REQUIRED"));
    expect(imageGate(article(), required).passed).toBe(false);
    expect(imageGate(article({ heroLanguages: ["es"] }), required).passed).toBe(true);
  });
});

describe("scheduleGate", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  it("needs a future time", () => {
    expect(scheduleGate(article(), now).passed).toBe(false);
    expect(
      scheduleGate(article({ scheduledAt: new Date("2026-12-05T09:00:00Z") }), now).passed,
    ).toBe(false);
    expect(
      scheduleGate(article({ scheduledAt: new Date("2026-12-05T11:00:00Z") }), now).passed,
    ).toBe(true);
  });
});

describe("publishableGates", () => {
  it("fails when the section is inactive", () => {
    const gates = publishableGates(article({ sectionActive: false }), config(), []);
    expect(gates.find((g) => g.gate === "section")?.passed).toBe(false);
  });
});
