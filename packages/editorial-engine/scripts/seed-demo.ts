/** Seeds FICTIONAL demo content into DATABASE_URL (or TEST_DATABASE_URL with --test). Never in production. */
import { loadEnv, loadTestEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { seedDemoContent } from "../src/demo.ts";

const env = process.argv.includes("--test") ? loadTestEnv() : loadEnv();
const created = await seedDemoContent(getPrisma(env), env);
console.log(`demo content: ${created} new stories`);
await disconnectPrisma();
