import { serve } from "@hono/node-server";
import { Redis } from "ioredis";
import { integrationStatus, loadEnv } from "@pressloom/config";
import { getPrisma } from "@pressloom/database";
import { ModelRouter } from "@pressloom/model-router";
import { logger } from "@pressloom/observability";
import { createApp } from "./app.ts";
import { createAuth } from "@pressloom/auth";

const env = loadEnv();
const configured = (n: Parameters<typeof integrationStatus>[1]) =>
  integrationStatus(env, n).status === "CONFIGURED";

const prisma = configured("database") ? getPrisma(env) : undefined;
const redis = configured("redis")
  ? new Redis(env.REDIS_URL as string, { lazyConnect: true, maxRetriesPerRequest: 1 })
  : undefined;
const router = configured("nebius") ? new ModelRouter(env) : undefined;
const auth = prisma && configured("auth") ? createAuth(env, prisma) : undefined;

const port = Number(process.env.API_PORT ?? 4000);
serve({ fetch: createApp({ env, prisma, redis, router, auth }).fetch, port }, (info) =>
  logger.info({ port: info.port, auth: Boolean(auth) }, "api listening"),
);
