/**
 * Generates hero images now, without the worker: for the stories given by id, or for every
 * candidate without one. --force replaces existing heroes.
 * Usage: pnpm images [articleId...] [--force]   (≈ 0.005 USD per image)
 */
import { loadEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { runImageJob } from "./images.ts";

const env = loadEnv();
const prisma = getPrisma(env);
const args = process.argv.slice(2);
const force = args.includes("--force");
let ids = args.filter((a) => !a.startsWith("--"));
try {
  if (!ids.length) {
    const rows = await prisma.article.findMany({
      where: {
        status: "CANDIDATE",
        deletedAt: null,
        ...(!force && { media: { none: { role: "HERO", removedAt: null } } }),
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });
    ids = rows.map((r) => r.id);
  }
  console.log(`${ids.length} story(ies)`);
  let total = 0;
  for (const articleId of ids) {
    try {
      const r = await runImageJob(env, prisma, { articleId, createdBy: "user:cli", force });
      if (r.skipped) console.log(`  – ${articleId}: ${r.reason}`);
      else {
        total += r.costUsd;
        console.log(`  ✔ ${articleId}: ${r.storageKey} (${r.costUsd.toFixed(4)} USD)`);
      }
    } catch (e) {
      console.log(`  ✘ ${articleId}: ${(e as Error).message}`);
    }
  }
  console.log(`Total: ${total.toFixed(4)} USD`);
} finally {
  await disconnectPrisma();
}
