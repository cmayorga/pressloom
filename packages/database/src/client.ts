import { PrismaPg } from "@prisma/adapter-pg";
import { requireIntegration, type Env } from "@pressloom/config";
import { PrismaClient } from "./generated/prisma/client.ts";

let client: PrismaClient | undefined;

/** Prisma 7 requires a driver adapter; we use node-postgres. */
export function getPrisma(env: Env): PrismaClient {
  if (!client) {
    requireIntegration(env, "database");
    const adapter = new PrismaPg({ connectionString: env.DATABASE_URL as string });
    client = new PrismaClient({ adapter });
  }
  return client;
}

export async function disconnectPrisma(): Promise<void> {
  await client?.$disconnect();
  client = undefined;
}
