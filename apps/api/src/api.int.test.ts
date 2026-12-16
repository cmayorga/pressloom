/**
 * Integration test (real Postgres, and Redis when the queues use it): health and the
 * editors-only auth flow.
 * Run: pnpm --filter @pressloom/api test:int   (needs `pnpm services:embedded` or `services:up`)
 */
import { randomUUID } from "node:crypto";
import { Redis } from "ioredis";
import { afterAll, describe, expect, it } from "vitest";
import { loadTestEnv } from "@pressloom/config";
import { site } from "@pressloom/site";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { createApp } from "./app.ts";
import { createAuth } from "@pressloom/auth";

const env = loadTestEnv();
const prisma = getPrisma(env);
const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 }) : undefined;
const app = createApp({ env, prisma, redis, auth: createAuth(env, prisma) });
const origin = env.APP_BASE_URL;
const email = `it-${randomUUID()}@example.test`;

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: { contains: email } } });
  await redis?.quit();
  await disconnectPrisma();
});

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, ...headers },
    body: JSON.stringify(body),
  });

describe("api integration", () => {
  it("health checks DB and Redis", async () => {
    const res = await app.request("/health");
    const body = (await res.json()) as { checks: Record<string, string> };
    expect(body.checks).toEqual({
      database: "OK",
      redis: redis ? "OK" : "NOT_CONFIGURED",
    });
  });

  it("refuses public sign-up: editors are created by the CLI only", async () => {
    const res = await post("/api/auth/sign-up/email", {
      email: `intruder-${email}`,
      password: randomUUID(),
      name: "Intruder",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" });
    expect(await prisma.user.count({ where: { email: `intruder-${email}` } })).toBe(0);
  });

  it("an editor signs in, keeps a session cookie and a wrong password is rejected", async () => {
    // Generated per run: no credential is written in the source.
    const password = randomUUID();
    // What `pnpm editor:create` does.
    await createAuth(env, prisma, { allowSignUp: true }).api.signUpEmail({
      body: { email, password, name: "IT Editor" },
    });
    const signIn = await post("/api/auth/sign-in/email", { email, password });
    expect(signIn.status).toBe(200);
    const cookie = signIn.headers.get("set-cookie");
    expect(cookie).toContain(`${site.id}.session_token=`);

    const session = await app.request("/api/auth/get-session", {
      headers: { Cookie: (cookie ?? "").split(";")[0] ?? "", Origin: origin },
    });
    const sessionBody = (await session.json()) as { user?: { email: string } } | null;
    expect(sessionBody?.user?.email).toBe(email);

    // Password is stored hashed, never in clear text.
    const account = await prisma.account.findFirst({ where: { user: { email } } });
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toContain(password);

    const bad = await post("/api/auth/sign-in/email", { email, password: randomUUID() });
    expect(bad.status).toBe(401);
  });

  it("rejects short passwords when creating an editor", async () => {
    await expect(
      createAuth(env, prisma, { allowSignUp: true }).api.signUpEmail({
        body: { email: `short-${email}`, password: randomUUID().slice(0, 5), name: "x" },
      }),
    ).rejects.toThrow();
  });
});
