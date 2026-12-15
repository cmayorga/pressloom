/**
 * Integration test (real Postgres): only PUBLISHED stories reach the public read model,
 * sections include their subsections, and the sitemap lists both.
 * Run: pnpm --filter @pressloom/content test:int   (needs `pnpm services:up` and the seed)
 */
import { afterAll, describe, expect, it } from "vitest";
import { loadTestEnv, type SectionSeed } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { createCandidate, transitionArticle, type Actor } from "@pressloom/editorial-engine";
import { DEFAULT_LANGUAGE as LANG, site } from "@pressloom/site";
import { ContentRepository } from "./queries.ts";

/** A parent section of the active site and its first subsection. */
const PARENT = site.sections.find((s) => s.children?.length)!;
const CHILD = PARENT.children![0]!;
const slug = (s: SectionSeed): string => s.names[LANG]!.slug;

const env = loadTestEnv();
const prisma = getPrisma(env);
const repo = new ContentRepository(prisma);
const system: Actor = { type: "system", id: "content-it" };
const tag = `cit${Date.now()}`;
const body = "A neighbour claims that his dog votes in the local elections. ".repeat(15);

async function story(headline: string, publish: boolean) {
  const c = await createCandidate(
    prisma,
    {
      sectionKey: CHILD.key,
      translation: { language: LANG, headline, dek: "Standfirst.", body },
    },
    system,
  );
  if (!c.ok) throw new Error(JSON.stringify(c.gates));
  if (publish) {
    await transitionArticle(prisma, { id: c.articleId, to: "APPROVED", actor: system });
    await transitionArticle(prisma, { id: c.articleId, to: "PUBLISHED", actor: system });
  }
  return c;
}

afterAll(async () => {
  await prisma.article.deleteMany({
    where: { translations: { some: { headline: { contains: tag } } } },
  });
  await disconnectPrisma();
});

describe("public content", () => {
  it("shows published stories only, under their subsection and its parent", async () => {
    const pub = await story(`Published ${tag}`, true);
    const draft = await story(`Candidate ${tag}`, false);
    if (!pub.ok || !draft.ok) throw new Error();

    expect(await repo.article(LANG, draft.slug)).toBeNull();
    const a = await repo.article(LANG, pub.slug);
    expect(a?.path).toBe(`/${LANG}/${slug(CHILD)}/${pub.slug}`);
    expect(a?.topSection.key).toBe(PARENT.key);
    expect(a?.body).toContain("votes in the local elections");

    const parent = await repo.sectionPage(LANG, slug(PARENT));
    expect(parent?.children.map((c) => c.key)).toContain(CHILD.key);
    expect(parent?.articles.some((x) => x.articleId === pub.articleId)).toBe(true);
    const sub = await repo.sectionPage(LANG, slug(CHILD));
    expect(sub?.parent?.key).toBe(PARENT.key);
    expect(sub?.articles.some((x) => x.articleId === draft.articleId)).toBe(false);

    const sitemap = await repo.sitemap(LANG);
    expect(sitemap.some((e) => e.path === a?.path)).toBe(true);
    expect(sitemap.some((e) => e.path === `/${LANG}/${slug(PARENT)}`)).toBe(true);
  });

  it("builds the menu with submenus", async () => {
    const tree = await repo.sectionTree(LANG);
    const parent = tree.find((s) => s.key === PARENT.key);
    expect(parent?.children.map((c) => c.slug)).toContain(slug(CHILD));
  });
});
