import { describe, expect, it } from "vitest";
import { inArticleSlots } from "./ads";

describe("inArticleSlots", () => {
  it("puts the first slot after paragraph 2 and then one every N", () => {
    expect(inArticleSlots(12, 4)).toEqual([1, 5, 9]);
  });
  it("never ends the story with an ad", () => {
    expect(inArticleSlots(6, 4)).toEqual([1]);
    expect(inArticleSlots(2, 4)).toEqual([]);
    expect(inArticleSlots(3, 4)).toEqual([1]);
  });
  it("keeps at least two paragraphs between slots", () => {
    expect(inArticleSlots(8, 1)).toEqual([1, 3, 5]);
  });
});
