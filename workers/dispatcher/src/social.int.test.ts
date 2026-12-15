/**
 * Integration test (real Postgres, fake Meta): a published story is posted once per network,
 * half-done Facebook posts only get their comment, and nothing is posted without the
 * configuration, a public domain or a published story.
 *
 * Run: pnpm --filter @pressloom/worker-dispatcher test:int   (needs `pnpm services:up` and .env)
 */
import { afterAll, describe, expect, it } from "vitest";
import { loadTestEnv, type Env } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { createCandidate, transitionArticle } from "@pressloom/editorial-engine";
import { metaConnectors, type SocialPublisher } from "@pressloom/social";
import { runSocialJob } from "./social.ts";
import { leafKeysOf } from "@pressloom/config";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";

const LEAF = leafKeysOf(site.sections);

/** Slug of a section in the default language. */
const leafSlug = (key: string): string => {
  const all = site.sections.flatMap((s) => [s, ...(s.children ?? [])]);
  return all.find((s) => s.key === key)?.names[DEFAULT_LANGUAGE]?.slug ?? key;
};

const base = loadTestEnv();
const prisma = getPrisma(base);
const tag = `soc-it-${Date.now()}`;
const env: Env = {
  ...base,
  APP_BASE_URL: "https://news.example.com",
  META_ACCESS_TOKEN: "token",
  META_PAGE_ID: "1",
  META_IG_USER_ID: "2",
};
const editor = { type: "user", id: "it-editor" } as const;

afterAll(async () => {
  await prisma.article.deleteMany({
    where: { translations: { some: { headline: { contains: tag } } } },
  });
  await disconnectPrisma();
});

let n = 0;
async function story(publish = true): Promise<string> {
  n++;
  const created = await createCandidate(
    prisma,
    {
      sectionKey: LEAF[0]!,
      translation: {
        language: DEFAULT_LANGUAGE,
        headline: `Man ${tag}-${n} reports his own echo to the police`,
        dek: "The echo declined to comment.",
        body: "A man reports his own echo for repeating everything he says. ".repeat(15),
        socialHook: "Nobody in the building saw it coming…\n👇 The ending is in the first comment",
        instagramCaption: "Nobody in the building saw it coming…\n\n#news",
      },
    },
    { type: "agent", id: "generator" },
  );
  if (!created.ok) throw new Error("candidate rejected");
  if (publish) {
    await transitionArticle(prisma, { id: created.articleId, to: "APPROVED", actor: editor });
    await transitionArticle(prisma, { id: created.articleId, to: "PUBLISHED", actor: editor });
  }
  return created.articleId;
}

function fakeMeta(opts: { failComment?: number } = {}) {
  const calls: string[] = [];
  let commentFailures = opts.failComment ?? 0;
  const publisher: SocialPublisher = {
    async publishFacebook({ message }) {
      calls.push(`fb:${message.slice(0, 10)}`);
      return { postId: `1_${calls.length}` };
    },
    async commentFacebook(postId, message) {
      calls.push(`comment:${postId}:${message}`);
      if (commentFailures-- > 0) throw new Error("comment down");
      return { commentId: `c${calls.length}` };
    },
    async publishInstagram({ imageUrl }) {
      calls.push(`ig:${imageUrl}`);
      return { mediaId: `m${calls.length}` };
    },
    async permalink(network, id) {
      return `https://example.com/${network}/${id}`;
    },
    async metrics() {
      return {};
    },
  };
  return {
    connectors: metaConnectors(publisher),
    calls,
    fetchImage: async () => Buffer.from("jpg"),
  };
}

const job = (articleId: string, network: "FACEBOOK" | "INSTAGRAM", retry?: boolean) => ({
  articleId,
  network,
  createdBy: "user:it-editor",
  ...(retry && { retry }),
});

describe("social posting", () => {
  it("posts a published story once, with the link in the first comment", async () => {
    const id = await story();
    const meta = fakeMeta();
    const first = await runSocialJob(env, prisma, job(id, "FACEBOOK"), meta);
    expect(first.outcome).toBe("published");
    const again = await runSocialJob(env, prisma, job(id, "FACEBOOK"), meta);
    expect(again).toEqual({ outcome: "skipped", reason: "already posted" });
    expect(meta.calls.filter((c) => c.startsWith("fb:"))).toHaveLength(1);
    expect(meta.calls.find((c) => c.startsWith("comment:"))).toContain(
      site.social.linkComment(
        `https://news.example.com/${DEFAULT_LANGUAGE}/${leafSlug(LEAF[0]!)}/`,
      ),
    );

    const ig = await runSocialJob(env, prisma, job(id, "INSTAGRAM"), meta);
    expect(ig.outcome).toBe("published");
    expect(meta.calls.find((c) => c.startsWith("ig:"))).toMatch(
      new RegExp(`^ig:https://news\\.example\\.com/social/${DEFAULT_LANGUAGE}/.+/portrait\\.jpg$`),
    );
    const rows = await prisma.socialPost.findMany({ where: { articleId: id } });
    expect(rows.map((r) => r.status)).toEqual(["PUBLISHED", "PUBLISHED"]);
    expect(rows.every((r) => r.permalink?.startsWith("https://example.com/"))).toBe(true);
  });

  it("keeps a half-done Facebook post and only retries the comment", async () => {
    const id = await story();
    const meta = fakeMeta({ failComment: 1 });
    // A plain network error is retriable: the job throws so BullMQ tries again.
    await expect(runSocialJob(env, prisma, job(id, "FACEBOOK"), meta)).rejects.toThrow(
      "comment down",
    );
    const row = await prisma.socialPost.findFirstOrThrow({ where: { articleId: id } });
    expect(row).toMatchObject({ status: "PUBLISHED", commentId: null });
    expect(row.lastError).toMatch(/link comment\) failed/);

    const retry = await runSocialJob(env, prisma, job(id, "FACEBOOK"), meta);
    expect(retry.outcome).toBe("published");
    expect(meta.calls.filter((c) => c.startsWith("fb:"))).toHaveLength(1);
    const done = await prisma.socialPost.findFirstOrThrow({ where: { articleId: id } });
    expect(done.commentId).not.toBeNull();
    expect(done.lastError).toBeNull();
  });

  it("refuses without configuration, on a local domain or for unpublished stories", async () => {
    const meta = fakeMeta();
    const id = await story();
    const noIg = await runSocialJob(
      { ...env, META_IG_USER_ID: undefined },
      prisma,
      job(id, "INSTAGRAM"),
      meta,
    );
    expect(noIg).toMatchObject({
      outcome: "failed",
      reason: expect.stringMatching(/META_IG_USER_ID/),
    });

    const local = await runSocialJob(
      { ...env, APP_BASE_URL: "http://localhost:3000" },
      prisma,
      job(id, "FACEBOOK"),
      meta,
    );
    expect(local).toMatchObject({
      outcome: "failed",
      reason: expect.stringMatching(/public domain/),
    });

    const draft = await story(false);
    expect(await runSocialJob(env, prisma, job(draft, "FACEBOOK"), meta)).toEqual({
      outcome: "skipped",
      reason: "story not published",
    });
    expect(await prisma.socialPost.count({ where: { articleId: draft } })).toBe(0);
    expect(meta.calls).toEqual([]);
  });

  it("does not guess after an interrupted attempt until an editor retries", async () => {
    const id = await story();
    await prisma.socialPost.create({
      data: { articleId: id, network: "INSTAGRAM", status: "PUBLISHING", requestedBy: "x" },
    });
    const meta = fakeMeta();
    // Still recent: it may be running, so nobody touches it.
    expect(await runSocialJob(env, prisma, job(id, "INSTAGRAM", true), meta)).toEqual({
      outcome: "skipped",
      reason: "another attempt is in progress",
    });
    await prisma.socialPost.updateMany({
      where: { articleId: id },
      data: { updatedAt: new Date(Date.now() - 11 * 60_000) },
    });
    const blind = await runSocialJob(env, prisma, job(id, "INSTAGRAM"), meta);
    expect(blind).toMatchObject({
      outcome: "failed",
      reason: expect.stringMatching(/interrupted/),
    });
    expect(meta.calls).toEqual([]);
    const retried = await runSocialJob(env, prisma, job(id, "INSTAGRAM", true), meta);
    expect(retried.outcome).toBe("published");
  });
});
