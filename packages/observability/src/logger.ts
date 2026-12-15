import { pino, type Logger } from "pino";
import { currentRunContext } from "./context.ts";

/** Keys that must never reach logs, at any depth pino can redact. */
const REDACT = [
  "apiKey",
  "*.apiKey",
  "authorization",
  "*.authorization",
  "headers.authorization",
  "password",
  "*.password",
  "secret",
  "*.secret",
  "token",
  "*.token",
];

const pretty = process.env.NODE_ENV !== "production" && process.env.LOG_PRETTY !== "false";

export const logger: Logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  base: { service: process.env.SERVICE_NAME ?? "pressloom" },
  redact: { paths: REDACT, censor: "[REDACTED]" },
  mixin: () => ({ ...currentRunContext() }),
  ...(pretty ? { transport: { target: "pino-pretty", options: { colorize: true } } } : {}),
});

export function childLogger(bindings: Record<string, unknown>): Logger {
  return logger.child(bindings);
}
