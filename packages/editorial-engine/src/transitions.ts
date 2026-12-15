import type { EditorialConfig } from "@pressloom/config";
import type { Actor, ActorType } from "./actor.ts";
import { publishableGates, scheduleGate } from "./gates.ts";
import type { ArticleSnapshot, ArticleStatus, BlockedSnapshot, GateResult } from "./types.ts";

interface TransitionRule<C> {
  /** Actor types allowed to request it. */
  actors: ActorType[];
  gates: (ctx: C) => GateResult[];
}

type Machine<S extends string, C> = Record<S, Partial<Record<S, TransitionRule<C>>>>;

export interface ArticleGateContext {
  article: ArticleSnapshot;
  blocked: BlockedSnapshot[];
  config: EditorialConfig;
  now: Date;
}

/** Editors decide; "system" covers seeds and scripted maintenance. Models never approve. */
const EDITOR: ActorType[] = ["user", "system"];
/** The publisher worker publishes due stories; an editor can publish by hand. */
const PUBLISHER: ActorType[] = ["worker", "user", "system"];
const none = () => [];

const publishable = ({ article, config, blocked }: ArticleGateContext) =>
  publishableGates(article, config, blocked);
const schedulable = (ctx: ArticleGateContext) => [
  ...publishable(ctx),
  scheduleGate(ctx.article, ctx.now),
];

/** Article lifecycle. Anything not listed is an invalid jump. */
export const ARTICLE_MACHINE: Machine<ArticleStatus, ArticleGateContext> = {
  CANDIDATE: {
    APPROVED: { actors: EDITOR, gates: publishable },
    SCHEDULED: { actors: EDITOR, gates: schedulable },
    REJECTED: { actors: EDITOR, gates: none },
  },
  APPROVED: {
    PUBLISHED: { actors: PUBLISHER, gates: publishable },
    SCHEDULED: { actors: EDITOR, gates: schedulable },
    CANDIDATE: { actors: EDITOR, gates: none },
    REJECTED: { actors: EDITOR, gates: none },
  },
  SCHEDULED: {
    PUBLISHED: { actors: PUBLISHER, gates: publishable },
    APPROVED: { actors: EDITOR, gates: none },
    REJECTED: { actors: EDITOR, gates: none },
  },
  PUBLISHED: {
    UNPUBLISHED: { actors: ["user", "worker", "system"], gates: none },
  },
  UNPUBLISHED: {
    APPROVED: { actors: EDITOR, gates: publishable },
    REJECTED: { actors: EDITOR, gates: none },
  },
  REJECTED: {
    // Rescued from the bin: back to the tray, never straight to publication.
    CANDIDATE: { actors: EDITOR, gates: none },
  },
};

export interface TransitionDecision {
  allowed: boolean;
  /** Set when the jump itself is not allowed (no gates were evaluated). */
  rejection?: "INVALID_TRANSITION" | "ACTOR_NOT_ALLOWED";
  gates: GateResult[];
}

export function decideTransition<S extends string, C>(
  machine: Machine<S, C>,
  from: S,
  to: S,
  actor: Actor,
  ctx: C,
): TransitionDecision {
  const rule = machine[from]?.[to];
  if (!rule) return { allowed: false, rejection: "INVALID_TRANSITION", gates: [] };
  if (!rule.actors.includes(actor.type)) {
    return { allowed: false, rejection: "ACTOR_NOT_ALLOWED", gates: [] };
  }
  const gates = rule.gates(ctx);
  return { allowed: gates.every((g) => g.passed), gates };
}

export const allowedTargets = <S extends string, C>(machine: Machine<S, C>, from: S): S[] =>
  Object.keys(machine[from] ?? {}) as S[];
