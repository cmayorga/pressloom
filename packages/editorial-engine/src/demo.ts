/**
 * FICTIONAL demo content for local development: a handful of published satirical stories so
 * the web has something to show before the generator exists. Never run in production.
 */
import type { Env } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";
import type { Actor } from "./actor.ts";
import { createCandidate, type CreateCandidateInput } from "./services/articles.ts";
import { transitionArticle } from "./services/transitions.ts";

const SEED: Actor = { type: "system", id: "demo-seed" };

const story = (
  sectionKey: string,
  headline: string,
  dek: string,
  paragraphs: string[],
): CreateCandidateInput => ({
  sectionKey,
  humorScore: 0.8,
  riskScore: 0.1,
  generation: { source: "demo-seed" },
  translation: { language: DEFAULT_LANGUAGE, headline, dek, body: paragraphs.join("\n\n") },
});

/** The site's demo stories (site/src/demo.ts) as candidates. */
export const DEMO_ARTICLES: CreateCandidateInput[] = site.demo.map((s) =>
  story(s.sectionKey, s.headline, s.dek, s.paragraphs),
);

/** Publishes the demo stories that do not exist yet. Returns how many were created. */
export async function seedDemoContent(prisma: PrismaClient, env: Env): Promise<number> {
  if (env.APP_ENV === "production") throw new Error("demo content is never seeded in production");
  let created = 0;
  for (const input of DEMO_ARTICLES) {
    const exists = await prisma.articleTranslation.findFirst({
      where: { language: DEFAULT_LANGUAGE, headline: input.translation.headline },
      select: { id: true },
    });
    if (exists) continue;
    const outcome = await createCandidate(prisma, input, SEED);
    if (!outcome.ok) {
      throw new Error(
        `demo story rejected: ${JSON.stringify(outcome.gates.filter((g) => !g.passed))}`,
      );
    }
    for (const to of ["APPROVED", "PUBLISHED"] as const) {
      const t = await transitionArticle(prisma, { id: outcome.articleId, to, actor: SEED });
      if (!t.allowed)
        throw new Error(`demo story could not reach ${to}: ${JSON.stringify(t.gates)}`);
    }
    created++;
  }
  return created;
}
