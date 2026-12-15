import { describe, expect, it } from "vitest";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";
import { defaultEditorialConfig } from "@pressloom/config";
import type { CreateCandidateInput, CreateCandidateOutcome } from "@pressloom/editorial-engine";
import { leafSections } from "./context.ts";
import {
  buildGeneratorGraph,
  selectIdeas,
  type GenerationContext,
  type ScoredIdea,
} from "./graph.ts";
import { extractJson, invokeJson, type ChatLike } from "./json.ts";
import { draftSchema } from "./schemas.ts";
import { stepOf } from "./testing.ts";

const body = (tag: string) =>
  Array.from(
    { length: 6 },
    (_, n) =>
      `Paragraph ${n + 1} of the story ${tag}: the residents of Little Fenwick still cannot believe it and the police have opened a file.`,
  ).join("\n\n");

const draft = (headline: string) => ({
  headline,
  dek: "It all happened before dawn and nobody can explain how.",
  body: body(headline),
  keywords: ["little fenwick", "crime"],
  imagePrompt: "tabloid photo, grainy black and white, a donkey in a town hall",
});

const IDEAS = [
  {
    sectionKey: "city-hall",
    headline: "Little Fenwick mayor resigns over a donkey",
    premise: "The donkey wins the no-confidence vote.",
  },
  {
    sectionKey: "office-life",
    headline: "Goat squats in the vicar's house in Upper Moreton",
    premise: "The goat demands its tithe.",
  },
  {
    sectionKey: "courts",
    headline: "Teapot tried for contempt of court in Cats Hollow",
    premise: "The teapot refuses to testify.",
  },
  {
    sectionKey: "invented-and-missing",
    headline: "A section the model made up",
    premise: "It must not get through.",
  },
];

/**
 * Replies according to which step is asking, told apart by the JSON each prompt requests (so
 * the test works with any site's wording); `scores` decides humour and risk per idea.
 */
function fakeModel(
  opts: { scores?: { humor: number; risk: number }[]; verdict?: string; log?: string[] } = {},
): ChatLike {
  return {
    async invoke(messages) {
      const user = messages.filter(([r]) => r === "user").at(-1)?.[1] ?? "";
      const step = stepOf(user);
      opts.log?.push(step);
      let reply: unknown;
      if (step === "ideas") reply = { ideas: IDEAS };
      else if (step === "score") {
        const s = opts.scores ?? IDEAS.map(() => ({ humor: 0.8, risk: 0.1 }));
        reply = { scores: s.map((x, index) => ({ index, ...x, reason: "ok" })) };
      } else if (step === "critique")
        reply = {
          humor: 0.8,
          risk: 0.1,
          realPeople: [],
          issues: [],
          verdict: opts.verdict ?? "ok",
        };
      else if (step === "social")
        reply = {
          facebook:
            "Nobody in Little Fenwick saw it coming.\nUntil the donkey arrived…\n👇 What happened next is in the first comment",
          instagram: "Nobody in Little Fenwick saw it coming…\n#news #satire",
        };
      else if (step === "revise") reply = draft("Headline fixed after the editor's review");
      else if (step === "write")
        reply = draft(IDEAS.find((i) => user.includes(i.headline))?.headline ?? "Headline");
      else reply = {};
      return { content: `<think>pensando…</think>\n\`\`\`json\n${JSON.stringify(reply)}\n\`\`\`` };
    },
  };
}

const context = (): GenerationContext => ({
  config: {
    ...defaultEditorialConfig,
    generation: { ...defaultEditorialConfig.generation, candidatesPerDay: 2 },
  },
  sections: leafSections(),
  recentHeadlines: [],
  rejections: [],
});

function deps(
  model: ChatLike,
  persist: (i: Omit<CreateCandidateInput, "batchId">) => Promise<CreateCandidateOutcome>,
) {
  return {
    writer: model,
    critic: model,
    scorer: model,
    modelIds: { writer: "w", critic: "c", scorer: "s" },
    persist,
  };
}

describe("json helpers", () => {
  it("extracts JSON after reasoning blocks and fences", () => {
    expect(extractJson('<think>{"no":1}</think> ```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it("gives the model a second chance with the validation error", async () => {
    const replies = [
      '{"headline":"corto"}',
      JSON.stringify(draft("Un titular suficientemente largo")),
    ];
    const seen: string[] = [];
    const model: ChatLike = {
      async invoke(m) {
        seen.push(m.at(-1)?.[1] ?? "");
        return { content: replies.shift() };
      },
    };
    const d = await invokeJson(model, "sys", "user", draftSchema);
    expect(d.headline).toBe("Un titular suficientemente largo");
    expect(seen[1]).toMatch(/does not match the required format/);
  });
});

describe("selectIdeas", () => {
  it("applies thresholds and spreads top-level sections", () => {
    const ctx = context();
    const s = (sectionKey: string, humor: number, risk: number): ScoredIdea => ({
      sectionKey,
      headline: sectionKey + " titular",
      premise: "p",
      humor,
      risk,
      reason: "",
    });
    const picked = selectIdeas(
      ctx,
      [
        s("neighbours", 0.95, 0.1),
        s("dating", 0.9, 0.1),
        s("office-life", 0.7, 0.1),
        s("travel", 0.99, 0.9),
        s("gadgets", 0.3, 0),
      ],
      2,
    );
    expect(picked.map((p) => p.sectionKey)).toEqual(["neighbours", "office-life"]);
  });
});

describe("generator graph", () => {
  it("creates the best candidates and drops unknown sections", async () => {
    const stored: Omit<CreateCandidateInput, "batchId">[] = [];
    const graph = buildGeneratorGraph(
      deps(
        fakeModel({
          scores: [
            { humor: 0.9, risk: 0.1 },
            { humor: 0.7, risk: 0.2 },
            { humor: 0.95, risk: 0.8 },
          ],
        }),
        async (i) => {
          stored.push(i);
          return { ok: true, articleId: `a${stored.length}`, slug: `s${stored.length}` };
        },
      ),
    );
    const out = await graph.invoke({ context: context() });
    expect(out.ideas).toHaveLength(3);
    expect(out.errors.some((e) => e.includes("unknown section"))).toBe(true);
    expect(out.results.filter((r) => r.ok)).toHaveLength(2);
    expect(stored.map((s) => s.sectionKey)).toEqual(["city-hall", "office-life"]);
    expect(stored[0]).toMatchObject({
      humorScore: 0.85,
      riskScore: 0.1,
      translation: { language: DEFAULT_LANGUAGE },
    });
    expect(stored[0]?.generation).toMatchObject({ models: { writer: "w" }, revised: false });
    // Step 6: social kit drafts travel with the candidate.
    expect(stored[0]?.translation.socialHook).toContain("first comment");
    expect(stored[0]?.translation.instagramCaption).toContain(site.social.instagramBioLine);
  });

  it("saves the story even when the social step fails", async () => {
    const base = fakeModel();
    const model: ChatLike = {
      async invoke(m) {
        if (stepOf(m.at(-1)?.[1] ?? "") === "social") throw new Error("timeout");
        return base.invoke(m);
      },
    };
    const stored: Omit<CreateCandidateInput, "batchId">[] = [];
    const out = await buildGeneratorGraph(
      deps(model, async (i) => {
        stored.push(i);
        return { ok: true, articleId: `a${stored.length}`, slug: `s${stored.length}` };
      }),
    ).invoke({ context: context() });
    expect(stored).toHaveLength(2);
    expect(stored[0]?.translation.socialHook).toBeUndefined();
    expect(out.errors.some((e) => e.startsWith("social"))).toBe(true);
  });

  it("stops without writing when no idea passes the thresholds", async () => {
    const log: string[] = [];
    const graph = buildGeneratorGraph(
      deps(fakeModel({ log, scores: IDEAS.map(() => ({ humor: 0.9, risk: 0.9 })) }), async () => {
        throw new Error("must not persist");
      }),
    );
    const out = await graph.invoke({ context: context() });
    expect(out.selected).toEqual([]);
    expect(log.includes("write")).toBe(false);
  });

  it("revises after a failed gate and retries once", async () => {
    let calls = 0;
    const graph = buildGeneratorGraph(
      deps(fakeModel(), async (i) => {
        calls++;
        if (i.translation.headline !== "Headline fixed after the editor's review") {
          return {
            ok: false,
            gates: [
              {
                gate: "content",
                passed: false,
                reasons: ["[en] the headline has 150 characters (maximum 140)"],
              },
            ],
          };
        }
        return { ok: true, articleId: `a${calls}`, slug: "s" };
      }),
    );
    const out = await graph.invoke({ context: context() });
    expect(out.results.every((r) => r.ok)).toBe(true);
    expect(calls).toBe(4);
  });

  it("discards stories the critique rejects", async () => {
    const graph = buildGeneratorGraph(
      deps(fakeModel({ verdict: "discard" }), async () => {
        throw new Error("must not persist");
      }),
    );
    const out = await graph.invoke({ context: context() });
    expect(out.stories).toEqual([]);
    expect(out.errors.some((e) => e.includes("discarded"))).toBe(true);
  });
});

describe("review failures", () => {
  it("keeps a story whose review failed, flagged as unreviewed", async () => {
    const base = fakeModel();
    const model: ChatLike = {
      async invoke(m, o) {
        const user = m.filter(([r]) => r === "user").at(-1)?.[1] ?? "";
        if (stepOf(user) === "critique" || user.includes("does not match the required format"))
          return { content: "sin json" };
        return base.invoke(m, o);
      },
    };
    const stored: Omit<CreateCandidateInput, "batchId">[] = [];
    const graph = buildGeneratorGraph(
      deps(model, async (i) => {
        stored.push(i);
        return { ok: true, articleId: "a", slug: "s" };
      }),
    );
    const out = await graph.invoke({ context: context() });
    expect(out.results.filter((r) => r.ok)).toHaveLength(2);
    expect(stored[0]?.generation).toMatchObject({
      critique: null,
      critiqueError: expect.stringMatching(/no JSON/),
    });
  });
});
