import { describe, expect, it } from "vitest";
import { currentRunContext, withRunContext } from "./context.ts";

describe("run context", () => {
  it("generates a correlation id and inherits it in nested scopes", async () => {
    await withRunContext({ workflow: "editorial" }, async () => {
      const outer = currentRunContext();
      expect(outer?.correlationId).toMatch(/[0-9a-f-]{36}/);
      await withRunContext({ agent: "fact-checker" }, async () => {
        const inner = currentRunContext();
        expect(inner).toMatchObject({
          correlationId: outer?.correlationId,
          workflow: "editorial",
          agent: "fact-checker",
        });
      });
    });
    expect(currentRunContext()).toBeUndefined();
  });
});
