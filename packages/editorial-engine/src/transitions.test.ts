import { describe, expect, it } from "vitest";
import { article, config } from "./fixtures.ts";
import {
  ARTICLE_MACHINE,
  allowedTargets,
  decideTransition,
  type ArticleGateContext,
} from "./transitions.ts";
import type { Actor } from "./actor.ts";
import type { ArticleSnapshot, ArticleStatus } from "./types.ts";

const user: Actor = { type: "user", id: "u1" };
const agent: Actor = { type: "agent", id: "generator" };
const worker: Actor = { type: "worker", id: "publisher" };
const now = new Date("2026-12-05T10:00:00Z");
const ctx = (over: Partial<ArticleSnapshot> = {}): ArticleGateContext => ({
  article: article(over),
  blocked: [],
  config: config(),
  now,
});
const decide = (from: ArticleStatus, to: ArticleStatus, actor: Actor, c = ctx()) =>
  decideTransition(ARTICLE_MACHINE, from, to, actor, c);

describe("ARTICLE_MACHINE", () => {
  it("lets an editor approve a candidate that passes the gates", () => {
    expect(decide("CANDIDATE", "APPROVED", user).allowed).toBe(true);
  });

  it("never lets a model approve or publish", () => {
    expect(decide("CANDIDATE", "APPROVED", agent).rejection).toBe("ACTOR_NOT_ALLOWED");
    expect(decide("APPROVED", "PUBLISHED", agent).rejection).toBe("ACTOR_NOT_ALLOWED");
  });

  it("forbids jumping from the tray straight to publication", () => {
    expect(decide("CANDIDATE", "PUBLISHED", user).rejection).toBe("INVALID_TRANSITION");
    expect(decide("REJECTED", "APPROVED", user).rejection).toBe("INVALID_TRANSITION");
  });

  it("re-checks the gates when the publisher publishes", () => {
    expect(decide("SCHEDULED", "PUBLISHED", worker).allowed).toBe(true);
    const blocked = { ...ctx(), blocked: [{ kind: "PERSON" as const, value: "anselmo" }] };
    const bad = ctx({
      translations: [{ ...article().translations[0]!, headline: "Anselmo roba una cola" }],
    });
    expect(
      decide("SCHEDULED", "PUBLISHED", worker, { ...bad, blocked: blocked.blocked }).allowed,
    ).toBe(false);
  });

  it("needs a future time to schedule", () => {
    expect(decide("CANDIDATE", "SCHEDULED", user).allowed).toBe(false);
    const later = ctx({ scheduledAt: new Date("2026-12-05T12:00:00Z") });
    expect(decide("CANDIDATE", "SCHEDULED", user, later).allowed).toBe(true);
  });

  it("lets rejected stories go back to the tray only", () => {
    expect(allowedTargets(ARTICLE_MACHINE, "REJECTED")).toEqual(["CANDIDATE"]);
    expect(allowedTargets(ARTICLE_MACHINE, "PUBLISHED")).toEqual(["UNPUBLISHED"]);
  });
});
