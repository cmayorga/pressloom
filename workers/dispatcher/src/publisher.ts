import type { PrismaClient } from "@pressloom/database";
import { transitionArticle, type Actor } from "@pressloom/editorial-engine";
import { logger } from "@pressloom/observability";

export const PUBLISHER_SCHEDULER = "publish-due";
export const PUBLISHER_ACTOR: Actor = { type: "worker", id: "publisher" };

export interface PublishResult {
  published: string[];
  /** Stories whose gates failed at publication time: they stay SCHEDULED for an editor. */
  blocked: { id: string; reasons: string[] }[];
}

/**
 * Publishes every SCHEDULED story whose time has come. The gates are evaluated again
 * (ARTICLE_MACHINE): a story edited into breaking a rule after scheduling is not published.
 * Idempotent: the conditional status update means two runs can never publish twice.
 */
export async function publishDueArticles(
  prisma: PrismaClient,
  now: Date = new Date(),
): Promise<PublishResult> {
  const due = await prisma.article.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: now }, deletedAt: null },
    select: { id: true },
    orderBy: { scheduledAt: "asc" },
    take: 50,
  });
  const result: PublishResult = { published: [], blocked: [] };
  for (const { id } of due) {
    try {
      const outcome = await transitionArticle(
        prisma,
        { id, to: "PUBLISHED", actor: PUBLISHER_ACTOR, expectedFrom: "SCHEDULED" },
        now,
      );
      if (outcome.allowed) result.published.push(id);
      else {
        const reasons = outcome.gates.flatMap((g) => (g.passed ? [] : g.reasons));
        result.blocked.push({ id, reasons: reasons.length ? reasons : [outcome.rejection ?? "?"] });
      }
    } catch (err) {
      // Changed by an editor meanwhile: nothing to do, the next run looks again.
      logger.warn({ articleId: id, err: (err as Error).message }, "publish skipped");
    }
  }
  if (result.published.length || result.blocked.length) logger.info(result, "publisher run");
  return result;
}
