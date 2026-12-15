/**
 * Runs one generation batch now (forces it even if today already has one).
 * Usage: pnpm generate [-- --sections crime,dating --n 4]
 *   --sections  only these sections (fill mode); --n  how many candidates (1–8)
 * Needs Postgres, the Nebius key and an active editorial config.
 */
import { loadEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { runGenerationJob } from "./generation.ts";

const env = loadEnv();
const prisma = getPrisma(env);
try {
  const arg = (name: string) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const sections = arg("--sections")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const count = arg("--n") ? Number(arg("--n")) : undefined;
  const r = await runGenerationJob(env, prisma, {
    createdBy: "user:cli",
    force: true,
    ...(sections?.length && { sections }),
    ...(count && Number.isFinite(count) && { count }),
  });
  if (r.skipped) console.log("skipped:", r.reason);
  else {
    console.log(
      `\nBatch ${r.batchId}: ${r.produced}/${r.requested} candidates · ${r.ideas} ideas · ${r.spentUsd.toFixed(4)} USD\n`,
    );
    for (const x of r.results)
      console.log(x.ok ? `  ✔ ${x.headline}` : `  ✘ ${x.headline} — ${x.reason}`);
    if (r.errors.length) console.log("\nAvisos:\n" + r.errors.map((e) => `  - ${e}`).join("\n"));
  }
} finally {
  await disconnectPrisma();
}
