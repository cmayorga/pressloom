/**
 * Applies all migrations and seeds to the integration-test database (TEST_DATABASE_URL).
 * Cross-platform replacement for `PRISMA_TARGET=test prisma migrate deploy && ... db seed`.
 */
import { spawnSync } from "node:child_process";

const env = { ...process.env, PRISMA_TARGET: "test" };
for (const args of [
  ["migrate", "deploy"],
  ["db", "seed"],
]) {
  const res = spawnSync("prisma", args, { stdio: "inherit", env, shell: true });
  if (res.status !== 0) process.exit(res.status ?? 1);
}
