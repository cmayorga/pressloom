import { describe, expect, it } from "vitest";
import { suggestHeadlines } from "./headlines.ts";
import type { ChatLike } from "./json.ts";

describe("suggestHeadlines", () => {
  it("returns distinct alternatives, never the current headline, without quotes", async () => {
    const prompts: string[] = [];
    const model: ChatLike = {
      async invoke(m) {
        prompts.push(m.at(-1)?.[1] ?? "");
        return {
          content: JSON.stringify({
            headlines: [
              "Scarecrow in Little Fenwick reports harassment",
              "«Eleven years staring at me»: man arrested for stabbing a scarecrow",
              "«Scarecrow in Little Fenwick reports harassment»",
              "Man arrested for stabbing his neighbour's scarecrow",
            ],
          }),
        };
      },
    };
    const out = await suggestHeadlines(
      model,
      {
        headline: "Man arrested for stabbing his neighbour's scarecrow",
        body: "Test report.",
        hint: "shorter please",
      },
      { count: 5 },
    );
    expect(out).toEqual([
      "Scarecrow in Little Fenwick reports harassment",
      "«Eleven years staring at me»: man arrested for stabbing a scarecrow",
    ]);
    expect(prompts[0]).toContain("shorter please");
  });
});
