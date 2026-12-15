import { describe, expect, it } from "vitest";
import { issueOf, roman } from "./i18n";

describe("masthead", () => {
  it("counts issues from the first one", () => {
    expect(issueOf(new Date("2026-12-01T10:00:00Z"))).toEqual({ year: 1, issue: 1 });
    expect(issueOf(new Date("2026-12-06T10:00:00Z")).issue).toBe(6);
    expect(issueOf(new Date("2027-12-02T10:00:00Z")).year).toBe(2);
  });
  it("writes years in Roman numerals", () => {
    expect([1, 4, 9, 14].map(roman)).toEqual(["I", "IV", "IX", "XIV"]);
  });
});
