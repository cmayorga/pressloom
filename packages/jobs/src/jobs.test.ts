import { describe, expect, it } from "vitest";
import { generationJobInput, imageJobInput } from "./index.ts";

describe("job payloads", () => {
  it("accept well-formed requests and reject bad actors or ids", () => {
    expect(generationJobInput.parse({ createdBy: "user:abc", force: true })).toEqual({
      createdBy: "user:abc",
      force: true,
    });
    expect(() => generationJobInput.parse({ createdBy: "abc" })).toThrow();
    expect(() => imageJobInput.parse({ articleId: "x", createdBy: "user:a" })).toThrow();
    expect(
      imageJobInput.parse({
        articleId: "00000000-0000-4000-8000-000000000001",
        createdBy: "user:a",
        scene: "A hen in court, waving a gavel.",
      }).scene,
    ).toBe("A hen in court, waving a gavel.");
  });
});
