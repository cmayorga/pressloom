/**
 * Integration test (real Postgres): a scheduled story is published once its time comes,
 * not before, and only once.
 *
 * Run: pnpm --filter @pressloom/worker-dispatcher test:int   (needs `pnpm services:up` and .env)
 */
import { afterAll, describe, expect, it } from "vitest";
import { loadTestEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { createCandidate, transitionArticle } from "@pressloom/editorial-engine";
import { publishDueArticles } from "./publisher.ts";
import { leafKeysOf } from "@pressloom/config";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";

const LEAF = leafKeysOf(site.sections);

const env = loadTestEnv();
const prisma = getPrisma(env);
const tag = `pub-it-${Date.now()}`;

afterAll(async () => {
  await prisma.article.deleteMany({
    where: { translations: { some: { headline: { contains: tag } } } },
  });
  await disconnectPrisma();
});

describe("publisher", () => {
  it("publishes due scheduled stories exactly once", async () => {
    const created = await createCandidate(
      prisma,
      {
        sectionKey: LEAF[0]!,
        translation: {
          language: DEFAULT_LANGUAGE,
          headline: `Un vecino ${tag} programa su propia boda`,
          dek: "La Guardia Civil asistió como testigo.",
          body: "Un vecino programa su propia boda para dentro de una hora. ".repeat(15),
        },
      },
      { type: "agent", id: "generator" },
    );
    if (!created.ok) throw new Error("candidate rejected");
    const now = new Date();
    const at = new Date(now.getTime() + 60 * 60_000);
    const scheduled = await transitionArticle(
      prisma,
      {
        id: created.articleId,
        to: "SCHEDULED",
        actor: { type: "user", id: "it-editor" },
        scheduledAt: at,
      },
      now,
    );
    expect(scheduled.allowed).toBe(true);

    const early = await publishDueArticles(prisma, new Date(at.getTime() - 60_000));
    expect(early.published).not.toContain(created.articleId);

    const due = await publishDueArticles(prisma, new Date(at.getTime() + 1000));
    expect(due.published).toContain(created.articleId);
    const article = await prisma.article.findUniqueOrThrow({ where: { id: created.articleId } });
    expect(article.status).toBe("PUBLISHED");

    const again = await publishDueArticles(prisma, new Date(at.getTime() + 2000));
    expect(again.published).not.toContain(created.articleId);
  });
});
