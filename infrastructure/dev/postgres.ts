/**
 * Embedded PostgreSQL for local development without Docker (or without internet: the
 * binaries come from the npm package). Listens where .env.example expects it
 * (127.0.0.1:5433, user "pressloom", trust authentication on the loopback interface only, so
 * no password exists anywhere), creates the development and test
 * databases, and keeps running until Ctrl+C. Data lives in .data/postgres.
 * Usage: pnpm services:embedded
 */
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

const root = join(import.meta.dirname, "..", "..");
const databaseDir = join(root, ".data", "postgres");
const port = Number(process.env.EMBEDDED_PG_PORT ?? 5433);

const pg = new EmbeddedPostgres({
  databaseDir,
  user: "pressloom",
  // Required by the library but unused: the cluster trusts local connections (see initdbFlags).
  password: randomUUID(),
  port,
  persistent: true,
  // UTF-8 everywhere: on Windows initdb would otherwise pick the ANSI code page (WIN1252).
  // Trust authentication: PostgreSQL only listens on localhost, and a development database
  // then needs no password in DATABASE_URL.
  initdbFlags: ["--encoding=UTF8", "--locale=C", "--auth=trust"],
  onLog: () => undefined,
});

if (!existsSync(join(databaseDir, "PG_VERSION"))) {
  console.log(`initialising ${databaseDir}`);
  await pg.initialise();
}
await pg.start();
for (const db of ["pressloom", "pressloom_test"]) {
  try {
    await pg.createDatabase(db);
    console.log(`created database ${db}`);
  } catch {
    // Already there.
  }
}
console.log(`PostgreSQL ready on 127.0.0.1:${port} (Ctrl+C to stop)`);

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());
setInterval(() => undefined, 1 << 30);
