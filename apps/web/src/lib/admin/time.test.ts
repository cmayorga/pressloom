import { describe, expect, it } from "vitest";
import { dateToZonedLocal, zonedLocalToDate } from "./time";

describe("Madrid wall-clock conversion", () => {
  it("handles winter (UTC+1) and summer (UTC+2)", () => {
    expect(zonedLocalToDate("2026-12-07T09:30", "Europe/Madrid").toISOString()).toBe(
      "2026-12-07T08:30:00.000Z",
    );
    expect(zonedLocalToDate("2026-07-07T09:30", "Europe/Madrid").toISOString()).toBe(
      "2026-07-07T07:30:00.000Z",
    );
  });

  it("round-trips and rejects garbage", () => {
    const d = new Date("2026-03-29T10:00:00Z"); // DST change day
    expect(zonedLocalToDate(dateToZonedLocal(d, "Europe/Madrid"), "Europe/Madrid")).toEqual(d);
    expect(() => zonedLocalToDate("mañana", "Europe/Madrid")).toThrow();
  });
});
