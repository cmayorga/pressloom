import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { requireIntegration, type Env } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import { site } from "@pressloom/site";

export interface AuthOptions {
  /** e.g. nextCookies() in the web app so server actions can set the session cookie. */
  plugins?: BetterAuthPlugin[];
  /**
   * Public sign-up is closed: only editors exist, created with `pnpm editor:create`, which
   * is the only caller that turns this on.
   */
  allowSignUp?: boolean;
}

/**
 * Better Auth: email + password, DB sessions, exact trusted origin, no public sign-up.
 * Mounted by the web app (dashboard /admin, server-side session reads) and by the API.
 * Email verification and OAuth stay off until an email provider / OAuth apps exist.
 */
export function createAuth(env: Env, prisma: PrismaClient, opts: AuthOptions = {}) {
  requireIntegration(env, "auth");
  return betterAuth({
    appName: site.name,
    baseURL: env.BETTER_AUTH_URL as string,
    secret: env.BETTER_AUTH_SECRET as string,
    basePath: "/api/auth",
    database: prismaAdapter(prisma, { provider: "postgresql", transaction: true }),
    // Exact origins only; never wildcards.
    trustedOrigins: [env.APP_BASE_URL],
    emailAndPassword: {
      enabled: true,
      disableSignUp: !opts.allowSignUp,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      useSecureCookies: env.APP_ENV !== "development",
      cookiePrefix: site.id,
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
    plugins: opts.plugins ?? [],
  });
}

export type Auth = ReturnType<typeof createAuth>;
