import { describe, expect, it } from "vitest";
import { defaultEditorialConfig, editorialConfigSchema } from "./editorial.ts";

describe("editorial config", () => {
  it("accepts the default configuration", () => {
    expect(editorialConfigSchema.parse(defaultEditorialConfig)).toEqual(defaultEditorialConfig);
  });

  it("rejects a body range that is empty", () => {
    const bad = structuredClone(defaultEditorialConfig);
    bad.content.maxBodyChars = bad.content.minBodyChars;
    expect(editorialConfigSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects fewer ideas than candidates", () => {
    const bad = structuredClone(defaultEditorialConfig);
    bad.generation.ideasPerRun = 2;
    expect(editorialConfigSchema.safeParse(bad).success).toBe(false);
  });

  it("only accepts active languages the product supports", () => {
    const bad = structuredClone(defaultEditorialConfig) as unknown as {
      languages: { active: string[] };
    };
    bad.languages.active = ["fr"];
    expect(editorialConfigSchema.safeParse(bad).success).toBe(false);
  });
});
