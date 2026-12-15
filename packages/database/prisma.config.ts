import { join } from "node:path";
import { config as loadDotenv } from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma 7 no longer loads .env; the repo keeps a single .env at the root.
loadDotenv({ path: join(import.meta.dirname, "..", "..", ".env"), quiet: true });

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // `prisma generate` does not need a database; migrate/seed fail loudly if unset.
    // PRISMA_TARGET=test points every command at the integration-test database.
    url:
      (process.env.PRISMA_TARGET === "test"
        ? process.env.TEST_DATABASE_URL
        : process.env.DATABASE_URL) ?? "",
  },
});
