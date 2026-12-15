import { describe, expect, it } from "vitest";
import { defaultEditorialConfig } from "@pressloom/config";
import { leafSections } from "./context.ts";
import type { GenerationContext } from "./graph.ts";
import { focusContext } from "./run.ts";

const context = (): GenerationContext => ({
  config: defaultEditorialConfig,
  sections: leafSections(),
  recentHeadlines: [],
  rejections: [],
});

describe("focusContext (fill mode)", () => {
  it("narrows the sections and the number of candidates", () => {
    const c = focusContext(context(), {
      sections: ["travel", "pets", "does-not-exist"],
      count: 6,
    });
    expect(c.sections.map((s) => s.key).sort()).toEqual(["pets", "travel"]);
    expect(c.config.generation.candidatesPerDay).toBe(6);
    expect(c.config.generation.ideasPerRun).toBeGreaterThanOrEqual(18);
  });

  it("keeps everything when the focus names no known section, and caps the count", () => {
    const all = context().sections.length;
    const c = focusContext(context(), { sections: ["does-not-exist"], count: 50 });
    expect(c.sections).toHaveLength(all);
    expect(c.config.generation.candidatesPerDay).toBe(8);
    expect(focusContext(context(), undefined)).toEqual(context());
  });
});
