/**
 * Integration test (real Postgres, fake models, no cost): a batch stores CANDIDATE stories
 * linked to a GenerationBatch and an AgentRun, and never approves anything.
 * Run: pnpm --filter @pressloom/agent-generator test:int   (needs `pnpm services:up`)
 */
import { afterAll, describe, expect, it } from "vitest";
import { loadTestEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import type { ChatLike } from "./json.ts";
import { runDailyBatch } from "./run.ts";
import { leafKeysOf } from "@pressloom/config";
import { site } from "@pressloom/site";
import { stepOf } from "./testing.ts";

const LEAF = leafKeysOf(site.sections);

const env = loadTestEnv();
const prisma = getPrisma(env);
const tag = `gen-it-${Date.now()}`;
const batches: string[] = [];

const paragraphs = (h: string) =>
  Array.from(
    { length: 6 },
    (_, n) =>
      `Paragraph ${n + 1} about ${h}: the neighbours still cannot believe it and the police report confirms it.`,
  ).join("\n\n");

const model: ChatLike = {
  async invoke(messages) {
    const user = messages.filter(([r]) => r === "user").at(-1)?.[1] ?? "";
    let reply: unknown = {};
    const step = stepOf(user);
    if (step === "ideas") {
      reply = {
        ideas: [
          {
            sectionKey: LEAF[0]!,
            headline: `Donkey wins the mayoral election ${tag}`,
            premise: "A no-confidence vote settled with hay.",
          },
          {
            sectionKey: LEAF.at(-1)!,
            headline: `Goat squats in the vestry ${tag}`,
            premise: "Demands its tithe in grass.",
          },
        ],
      };
    } else if (step === "score") {
      reply = {
        scores: [
          { index: 0, humor: 0.9, risk: 0.1, reason: "" },
          { index: 1, humor: 0.8, risk: 0.1, reason: "" },
        ],
      };
    } else if (step === "write") {
      const h =
        [`Donkey wins the mayoral election ${tag}`, `Goat squats in the vestry ${tag}`].find((x) =>
          user.includes(x),
        ) ?? tag;
      reply = {
        headline: h,
        dek: "It all happened before dawn.",
        body: paragraphs(h),
        keywords: ["town"],
        imagePrompt: "tabloid photo of a donkey",
      };
    } else if (step === "critique") {
      reply = { humor: 0.8, risk: 0.1, realPeople: [], issues: [], verdict: "ok" };
    }
    return { content: JSON.stringify(reply) };
  },
};

afterAll(async () => {
  await prisma.article.deleteMany({ where: { batchId: { in: batches } } });
  await prisma.agentRun.deleteMany({ where: { threadId: { in: batches } } });
  await prisma.generationBatch.deleteMany({ where: { id: { in: batches } } });
  await disconnectPrisma();
});

describe("runDailyBatch", () => {
  it("stores candidates for the batch and records the run", async () => {
    const summary = await runDailyBatch(prisma, {
      createdBy: "system:test",
      timeZone: "Europe/Madrid",
      models: {
        writer: model,
        critic: model,
        scorer: model,
        modelIds: { writer: "w", critic: "c", scorer: "s" },
      },
    });
    batches.push(summary.batchId);
    expect(summary).toMatchObject({ status: "SUCCEEDED", produced: 2, ideas: 2 });

    const batch = await prisma.generationBatch.findUniqueOrThrow({
      where: { id: summary.batchId },
    });
    expect(batch).toMatchObject({ status: "SUCCEEDED", produced: 2 });
    expect(batch.finishedAt).not.toBeNull();

    const articles = await prisma.article.findMany({
      where: { batchId: summary.batchId },
      include: { translations: true },
    });
    expect(articles.map((a) => a.status)).toEqual(["CANDIDATE", "CANDIDATE"]);
    expect(articles[0]?.generation).toMatchObject({ models: { writer: "w" } });

    const run = await prisma.agentRun.findFirstOrThrow({ where: { threadId: summary.batchId } });
    expect(run).toMatchObject({ agent: "generator", status: "SUCCEEDED" });
  });
});
