import type { PrismaClient } from "@pressloom/database";
import { actorToString, type Actor } from "../actor.ts";
import { ARTICLE_MACHINE, decideTransition, type TransitionDecision } from "../transitions.ts";
import type { ArticleStatus } from "../types.ts";
import { getActiveConfig } from "./config.ts";
import { EditorialError, enqueueOutbox } from "./db.ts";
import { loadArticleSnapshot, loadBlocked } from "./snapshots.ts";

export interface TransitionRequest {
  id: string;
  to: ArticleStatus;
  actor: Actor;
  /** Optimistic concurrency: the status the caller believes the article is in. */
  expectedFrom?: ArticleStatus;
  /** Required for SCHEDULED. */
  scheduledAt?: Date;
  /** Stored as the rejection reason when going to REJECTED. */
  reason?: string;
  correlationId?: string;
}

export interface TransitionOutcome extends TransitionDecision {
  from: ArticleStatus;
  to: ArticleStatus;
  configVersion: number;
}

const REVIEW_TARGETS: ArticleStatus[] = ["APPROVED", "SCHEDULED", "REJECTED"];

/**
 * Requests an article transition. Gates are evaluated on a snapshot read inside the same
 * transaction; the update is conditional on the status not having changed meanwhile.
 * Rejections are recorded as EditorialEvents too, and are returned (not thrown).
 */
export async function transitionArticle(
  prisma: PrismaClient,
  req: TransitionRequest,
  now: Date = new Date(),
): Promise<TransitionOutcome> {
  return prisma.$transaction(async (tx) => {
    const { version, config } = await getActiveConfig(tx);
    const snapshot = await loadArticleSnapshot(tx, req.id);
    const from = snapshot.status;
    if (req.expectedFrom && req.expectedFrom !== from) {
      throw new EditorialError(
        "CONCURRENT_MODIFICATION",
        `article ${req.id} is ${from}, expected ${req.expectedFrom}`,
      );
    }
    if (req.to === "SCHEDULED" && !req.scheduledAt) {
      throw new EditorialError("INVALID_INPUT", "scheduledAt is required to schedule");
    }
    const article =
      req.to === "SCHEDULED" ? { ...snapshot, scheduledAt: req.scheduledAt ?? null } : snapshot;
    const decision = decideTransition(ARTICLE_MACHINE, from, req.to, req.actor, {
      article,
      blocked: await loadBlocked(tx, now),
      config,
      now,
    });
    if (decision.allowed) {
      const reviewed = REVIEW_TARGETS.includes(req.to) && req.actor.type === "user";
      const { count } = await tx.article.updateMany({
        where: { id: req.id, status: from },
        data: {
          status: req.to,
          ...(req.to === "PUBLISHED" ? { publishedAt: now } : {}),
          ...(req.to === "SCHEDULED" ? { scheduledAt: req.scheduledAt ?? null } : {}),
          ...(req.to === "APPROVED" ? { scheduledAt: null } : {}),
          ...(req.to === "REJECTED" ? { rejectionReason: req.reason ?? null } : {}),
          ...(reviewed ? { reviewedBy: req.actor.id, reviewedAt: now } : {}),
        },
      });
      if (count !== 1) {
        throw new EditorialError(
          "CONCURRENT_MODIFICATION",
          `article ${req.id} changed concurrently`,
        );
      }
      await enqueueOutbox(tx, "article.status_changed", {
        articleId: req.id,
        from,
        to: req.to,
        actor: actorToString(req.actor),
        correlationId: req.correlationId ?? null,
      });
    }
    await tx.editorialEvent.create({
      data: {
        entityType: "article",
        entityId: req.id,
        fromStatus: from,
        toStatus: req.to,
        allowed: decision.allowed,
        gateResults: {
          configVersion: version,
          rejection: decision.rejection ?? null,
          gates: decision.gates,
        } as object,
        actor: actorToString(req.actor),
        reason: req.reason ?? null,
      },
    });
    return { ...decision, from, to: req.to, configVersion: version };
  });
}
