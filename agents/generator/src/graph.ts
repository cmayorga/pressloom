import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { EditorialConfig } from "@pressloom/config";
import type { CreateCandidateInput, CreateCandidateOutcome } from "@pressloom/editorial-engine";
import { logger } from "@pressloom/observability";
import { DEFAULT_LANGUAGE } from "@pressloom/site";
import { invokeJson, type ChatLike } from "./json.ts";
import { writeSocialCopy, type SocialCopy } from "./social.ts";
import {
  critiquePrompt,
  critiqueProblems,
  EDITORIAL_SYSTEM,
  ideasPrompt,
  PROMPT_VERSION,
  revisePrompt,
  scorePrompt,
  writePrompt,
  type SectionOption,
} from "./prompts.ts";
import {
  critiqueSchema,
  draftSchema,
  ideasReplySchema,
  scoresReplySchema,
  type Critique,
  type Draft,
  type Idea,
} from "./schemas.ts";

/** What the graph needs from the database, loaded once by deterministic code. */
export interface GenerationContext {
  config: EditorialConfig;
  sections: SectionOption[];
  recentHeadlines: string[];
  rejections: { headline: string; reason: string }[];
}

export interface GeneratorDeps {
  writer: ChatLike;
  critic: ChatLike;
  scorer: ChatLike;
  /** Model ids, recorded in each candidate's `generation`. */
  modelIds: { writer: string; critic: string; scorer: string };
  /** The only write the graph can do: hand a candidate to the editorial engine. */
  persist: (input: Omit<CreateCandidateInput, "batchId">) => Promise<CreateCandidateOutcome>;
  signal?: AbortSignal;
}

export interface ScoredIdea extends Idea {
  humor: number;
  risk: number;
  reason: string;
}

export interface WrittenStory {
  idea: ScoredIdea;
  draft: Draft;
  critique?: Critique;
  /** Set when the review step failed: the story still reaches the tray, flagged. */
  critiqueError?: string;
  revised: boolean;
  /** Social kit drafts (step 6); missing if that step failed. */
  social?: SocialCopy;
}

export type StoryResult =
  | { ok: true; articleId: string; slug: string; headline: string }
  | { ok: false; headline: string; reason: string };

const append = <T>(a: T[], b: T[]): T[] => a.concat(b);

export const GeneratorState = Annotation.Root({
  context: Annotation<GenerationContext>,
  ideas: Annotation<Idea[]>({ reducer: (_a, b) => b, default: () => [] }),
  scored: Annotation<ScoredIdea[]>({ reducer: (_a, b) => b, default: () => [] }),
  selected: Annotation<ScoredIdea[]>({ reducer: (_a, b) => b, default: () => [] }),
  stories: Annotation<WrittenStory[]>({ reducer: (_a, b) => b, default: () => [] }),
  results: Annotation<StoryResult[]>({ reducer: append, default: () => [] }),
  errors: Annotation<string[]>({ reducer: append, default: () => [] }),
});
export type GeneratorStateType = typeof GeneratorState.State;

/** Top-level key of a section, to spread the tray across the menu. */
const topOf = (ctx: GenerationContext, key: string): string =>
  ctx.sections.find((s) => s.key === key)?.parent ?? key;

/**
 * Keeps ideas inside the thresholds, best humour first (risk breaks ties), and avoids two
 * stories from the same top-level section while there are other options.
 */
export function selectIdeas(
  ctx: GenerationContext,
  scored: ScoredIdea[],
  count: number,
): ScoredIdea[] {
  const { maxRiskScore, minHumorScore } = ctx.config.generation;
  const eligible = scored
    .filter((i) => i.risk <= maxRiskScore && i.humor >= minHumorScore)
    .sort((a, b) => b.humor - a.humor || a.risk - b.risk);
  const picked: ScoredIdea[] = [];
  const usedTops = new Set<string>();
  for (const i of eligible) {
    if (picked.length === count) break;
    if (usedTops.has(topOf(ctx, i.sectionKey))) continue;
    picked.push(i);
    usedTops.add(topOf(ctx, i.sectionKey));
  }
  for (const i of eligible) {
    if (picked.length === count) break;
    if (!picked.includes(i)) picked.push(i);
  }
  return picked;
}

/** Runs `fn` on every item in parallel; a failing item becomes an error, not a failed batch. */
async function settle<T, R>(items: T[], fn: (item: T) => Promise<R>, label: (item: T) => string) {
  const out = await Promise.allSettled(items.map(fn));
  const ok: R[] = [];
  const errors: string[] = [];
  out.forEach((r, n) => {
    if (r.status === "fulfilled") ok.push(r.value);
    else errors.push(`${label(items[n]!)}: ${(r.reason as Error)?.message ?? String(r.reason)}`);
  });
  return { ok, errors };
}

export function buildGeneratorGraph(deps: GeneratorDeps) {
  const opts = deps.signal ? { signal: deps.signal } : {};
  const sectionOf = (ctx: GenerationContext, key: string) =>
    ctx.sections.find((s) => s.key === key);

  const ideas = async (s: GeneratorStateType) => {
    const g = s.context.config.generation;
    const reply = await invokeJson(
      deps.writer,
      EDITORIAL_SYSTEM,
      ideasPrompt({
        count: g.ideasPerRun,
        sections: s.context.sections,
        recentHeadlines: s.context.recentHeadlines,
        rejections: s.context.rejections,
      }),
      ideasReplySchema,
      opts,
    );
    const valid = reply.ideas.filter((i) => sectionOf(s.context, i.sectionKey));
    const dropped = reply.ideas.length - valid.length;
    return {
      ideas: valid,
      errors: dropped ? [`ideas: ${dropped} with an unknown section were dropped`] : [],
    };
  };

  const score = async (s: GeneratorStateType) => {
    if (s.ideas.length === 0) return { scored: [], selected: [] };
    const g = s.context.config.generation;
    const reply = await invokeJson(
      deps.scorer,
      EDITORIAL_SYSTEM,
      scorePrompt(s.ideas, g),
      scoresReplySchema,
      opts,
    );
    const byIndex = new Map(reply.scores.map((x) => [x.index, x]));
    // An idea the scorer skipped is treated as unscored: it never reaches the tray.
    const scored: ScoredIdea[] = s.ideas.flatMap((idea, n) => {
      const x = byIndex.get(n);
      return x ? [{ ...idea, humor: x.humor, risk: x.risk, reason: x.reason }] : [];
    });
    return { scored, selected: selectIdeas(s.context, scored, g.candidatesPerDay) };
  };

  const write = async (s: GeneratorStateType) => {
    const content = s.context.config.content;
    const { ok, errors } = await settle(
      s.selected,
      async (idea): Promise<WrittenStory> => {
        const draft = await invokeJson(
          deps.writer,
          EDITORIAL_SYSTEM,
          writePrompt(idea, sectionOf(s.context, idea.sectionKey), content),
          draftSchema,
          opts,
        );
        return { idea, draft, revised: false };
      },
      (i) => `write "${i.headline}"`,
    );
    return { stories: ok, errors };
  };

  const critique = async (s: GeneratorStateType) => {
    const content = s.context.config.content;
    const { maxRiskScore, minHumorScore } = s.context.config.generation;
    const { ok, errors } = await settle(
      s.stories,
      async (story): Promise<WrittenStory | null> => {
        let c: Critique;
        try {
          c = await invokeJson(
            deps.critic,
            EDITORIAL_SYSTEM,
            critiquePrompt(story.draft),
            critiqueSchema,
            opts,
          );
        } catch (e) {
          // A human reviews every candidate anyway: an unreviewed story is flagged, not lost.
          if (deps.signal?.aborted) throw e;
          return { ...story, critiqueError: (e as Error).message };
        }
        if (
          c.verdict === "discard" ||
          c.risk > maxRiskScore + 0.3 ||
          c.humor < minHumorScore - 0.3
        ) {
          logger.info(
            { headline: story.draft.headline, critique: c },
            "story discarded by critique",
          );
          return null;
        }
        const problems = critiqueProblems(c);
        if (c.verdict === "ok" && problems.length === 0) return { ...story, critique: c };
        const draft = await invokeJson(
          deps.writer,
          EDITORIAL_SYSTEM,
          revisePrompt(
            story.draft,
            problems.length ? problems : ["Mejora la gracia del remate."],
            content,
          ),
          draftSchema,
          opts,
        );
        return { ...story, draft, critique: c, revised: true };
      },
      (st) => `critique "${st.draft.headline}"`,
    );
    const kept = ok.filter((x): x is WrittenStory => x !== null);
    const discarded = ok.length - kept.length;
    return {
      stories: kept,
      errors: [...errors, ...(discarded ? [`critique: ${discarded} story(ies) discarded`] : [])],
    };
  };

  // Step 6: social kit drafts. A failure only leaves the kit empty (the editor can ask again).
  const social = async (s: GeneratorStateType) => {
    const errors: string[] = [];
    const stories = await Promise.all(
      s.stories.map(async (story): Promise<WrittenStory> => {
        try {
          return { ...story, social: await writeSocialCopy(deps.writer, story.draft, opts) };
        } catch (e) {
          if (deps.signal?.aborted) throw e;
          errors.push(`social "${story.draft.headline}": ${(e as Error).message}`);
          return story;
        }
      }),
    );
    return { stories, errors };
  };

  const persist = async (s: GeneratorStateType) => {
    const content = s.context.config.content;
    const results: StoryResult[] = [];
    // Sequential: slugs are unique per language and createCandidate runs in a transaction.
    for (const story of s.stories) {
      let draft = story.draft;
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const humor = story.critique
            ? (story.critique.humor + story.idea.humor) / 2
            : story.idea.humor;
          const risk = Math.max(story.idea.risk, story.critique?.risk ?? 0);
          const outcome = await deps.persist({
            sectionKey: story.idea.sectionKey,
            humorScore: Math.round(humor * 100) / 100,
            riskScore: Math.round(risk * 100) / 100,
            generation: {
              promptVersion: PROMPT_VERSION,
              models: deps.modelIds,
              idea: {
                headline: story.idea.headline,
                premise: story.idea.premise,
                reason: story.idea.reason,
              },
              critique: story.critique ?? null,
              ...(story.critiqueError && { critiqueError: story.critiqueError }),
              revised: story.revised || attempt > 0,
              imagePrompt: draft.imagePrompt,
              ...(draft.imageAlt && { imageAlt: draft.imageAlt }),
            },
            translation: {
              language: DEFAULT_LANGUAGE,
              headline: draft.headline,
              dek: draft.dek,
              body: draft.body,
              keywords: draft.keywords,
              ...(draft.seoTitle && { seoTitle: draft.seoTitle }),
              ...(draft.metaDescription && { metaDescription: draft.metaDescription }),
              // Drafts written for the first version; a corrected story keeps them anyway.
              ...(story.social && story.social),
            },
          });
          if (outcome.ok) {
            results.push({
              ok: true,
              articleId: outcome.articleId,
              slug: outcome.slug,
              headline: draft.headline,
            });
            break;
          }
          const reasons = outcome.gates.filter((g) => !g.passed).flatMap((g) => g.reasons);
          if (attempt === 1) {
            results.push({
              ok: false,
              headline: draft.headline,
              reason: `gates: ${reasons.join("; ")}`,
            });
            break;
          }
          draft = await invokeJson(
            deps.writer,
            EDITORIAL_SYSTEM,
            revisePrompt(
              draft,
              reasons.map((r) => `Automatic check: ${r}`),
              content,
            ),
            draftSchema,
            opts,
          );
        }
      } catch (e) {
        results.push({ ok: false, headline: draft.headline, reason: (e as Error).message });
      }
    }
    return { results };
  };

  return new StateGraph(GeneratorState)
    .addNode("brainstorm", ideas)
    .addNode("rate", score)
    .addNode("draft", write)
    .addNode("review", critique)
    .addNode("social", social)
    .addNode("save", persist)
    .addEdge(START, "brainstorm")
    .addEdge("brainstorm", "rate")
    .addConditionalEdges("rate", (s) => (s.selected.length ? "draft" : END), ["draft", END])
    .addConditionalEdges("draft", (s) => (s.stories.length ? "review" : END), ["review", END])
    .addConditionalEdges("review", (s) => (s.stories.length ? "social" : END), ["social", END])
    .addEdge("social", "save")
    .addEdge("save", END)
    .compile();
}
