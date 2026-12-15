import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import type { Env } from "@pressloom/config";
import type { Auth } from "@pressloom/auth";
import { healthReport, type HealthDeps } from "./health.ts";

export interface AppDeps extends HealthDeps {
  env: Env;
  auth?: Auth | undefined;
}

export function createApp(deps: AppDeps) {
  const app = new Hono();

  app.use("*", secureHeaders());
  app.use(
    "/api/*",
    cors({
      origin: [deps.env.APP_BASE_URL],
      credentials: true,
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
    }),
  );

  app.get("/health", async (c) => {
    const report = await healthReport(deps);
    return c.json(report, report.status === "OK" ? 200 : 503);
  });

  const { auth } = deps;
  if (auth) {
    app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));
  } else {
    app.all("/api/auth/*", (c) => c.json({ error: "auth is NOT_CONFIGURED" }, 503));
  }

  return app;
}
