/**
 * Integration test (real Postgres): candidate → edit → approve → publish, plus rejections.
 * Run: pnpm --filter @pressloom/editorial-engine test:int   (needs `pnpm services:up`)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadTestEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import type { Actor } from "../actor.ts";
import { longBody } from "../fixtures.ts";
import { createCandidate, editTranslation } from "./articles.ts";
import { transitionArticle } from "./transitions.ts";
import { leafKeysOf } from "@pressloom/config";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";

const LEAF = leafKeysOf(site.sections);

const env = loadTestEnv();
const prisma = getPrisma(env);
const generator: Actor = { type: "agent", id: "generator" };
const editor: Actor = { type: "user", id: "it-editor" };
const tag = `it-${Date.now()}`;

const input = (headline: string, body = longBody()) => ({
  sectionKey: LEAF[0]!,
  humorScore: 0.7,
  riskScore: 0.1,
  translation: { language: DEFAULT_LANGUAGE, headline, dek: "Entradilla de prueba.", body },
});

beforeAll(async () => {
  await prisma.blockedEntity.upsert({
    where: { kind_value: { kind: "PERSON", value: `persona real ${tag}` } },
    create: {
      kind: "PERSON",
      value: `persona real ${tag}`,
      reason: "test",
      createdBy: "system:test",
    },
    update: {},
  });
});

afterAll(async () => {
  await prisma.article.deleteMany({
    where: { translations: { some: { headline: { contains: tag } } } },
  });
  await prisma.blockedEntity.deleteMany({ where: { value: { contains: tag } } });
  await disconnectPrisma();
});

describe("article lifecycle", () => {
  it("creates, edits, approves and publishes a story", async () => {
    const created = await createCandidate(
      prisma,
      input(`Un vecino ${tag} pinta su casa`),
      generator,
    );
    if (!created.ok) throw new Error("candidate rejected");

    const edit = await editTranslation(
      prisma,
      {
        articleId: created.articleId,
        language: DEFAULT_LANGUAGE,
        expectedRevision: 1,
        patch: { headline: `Un vecino ${tag} pinta su gato` },
      },
      editor,
    );
    expect(edit.revision).toBe(2);
    expect(edit.slug).toContain("pinta-su-gato");
    await expect(
      editTranslation(
        prisma,
        {
          articleId: created.articleId,
          language: DEFAULT_LANGUAGE,
          expectedRevision: 1,
          patch: { dek: "x" },
        },
        editor,
      ),
    ).rejects.toThrow(/revision/);

    expect(
      (await transitionArticle(prisma, { id: created.articleId, to: "APPROVED", actor: generator }))
        .allowed,
    ).toBe(false);
    expect(
      (await transitionArticle(prisma, { id: created.articleId, to: "APPROVED", actor: editor }))
        .allowed,
    ).toBe(true);
    const pub = await transitionArticle(prisma, {
      id: created.articleId,
      to: "PUBLISHED",
      actor: { type: "worker", id: "publisher" },
    });
    expect(pub.allowed).toBe(true);
    const row = await prisma.article.findUniqueOrThrow({ where: { id: created.articleId } });
    expect(row.status).toBe("PUBLISHED");
    expect(row.publishedAt).not.toBeNull();
    expect(row.reviewedBy).toBe("it-editor");
    const events = await prisma.outboxEvent.count({
      where: { payload: { path: ["articleId"], equals: created.articleId } },
    });
    expect(events).toBe(3);
  });

  it("refuses candidates that mention a blocked person or are too short", async () => {
    const blocked = await createCandidate(
      prisma,
      input(`Noticia ${tag}`, `${longBody()} Según Persona Real ${tag}, todo es mentira.`),
      generator,
    );
    expect(blocked.ok).toBe(false);
    const short = await createCandidate(
      prisma,
      input(`Corta ${tag}`, "Demasiado corta."),
      generator,
    );
    expect(short.ok).toBe(false);
  });

  it("stores the rejection reason and gives unique slugs", async () => {
    const a = await createCandidate(prisma, input(`Mismo titular ${tag}`), generator);
    const b = await createCandidate(prisma, input(`Mismo titular ${tag}`), generator);
    if (!a.ok || !b.ok) throw new Error("candidate rejected");
    expect(b.slug).toBe(`${a.slug}-2`);
    await transitionArticle(prisma, {
      id: a.articleId,
      to: "REJECTED",
      actor: editor,
      reason: "no tiene gracia",
    });
    const row = await prisma.article.findUniqueOrThrow({ where: { id: a.articleId } });
    expect(row).toMatchObject({ status: "REJECTED", rejectionReason: "no tiene gracia" });
  });
});
