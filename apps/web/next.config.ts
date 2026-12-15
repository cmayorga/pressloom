import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { config as loadDotenv } from "dotenv";
import type { NextConfig } from "next";

// The monorepo keeps one .env at the root; real environment variables win over it.
for (let dir = process.cwd(); ; dir = dirname(dir)) {
  if (existsSync(join(dir, "pnpm-workspace.yaml"))) {
    loadDotenv({ path: join(dir, ".env"), quiet: true });
    break;
  }
  if (dirname(dir) === dir) break;
}

const isDev = process.env.NODE_ENV !== "production";
/** HTTPS-only directives apply where the site is actually served over TLS. */
const isTls = process.env.APP_ENV === "production" || process.env.APP_ENV === "staging";
const assetsOrigin = (() => {
  try {
    return process.env.R2_PUBLIC_BASE_URL ? new URL(process.env.R2_PUBLIC_BASE_URL).origin : "";
  } catch {
    return "";
  }
})();

/**
 * AdSense (ADS_MODE=adsense) loads scripts, frames and images from many Google hosts
 * (googlesyndication, doubleclick, gstatic, fundingchoices, adtrafficquality…) that change
 * over time; Google recommends allowing https: rather than a fixed list. Only in that mode.
 */
const adsense = process.env.ADS_MODE === "adsense" && Boolean(process.env.ADSENSE_CLIENT);

/**
 * CSP. Next's inline bootstrap scripts need 'unsafe-inline' without nonces; nonce-based
 * CSP forces fully dynamic rendering, so it is deferred to the hardening milestone (H12).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}${adsense ? " https:" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  adsense
    ? "img-src 'self' data: https:"
    : `img-src 'self' data:${assetsOrigin ? ` ${assetsOrigin}` : ""}`,
  "font-src 'self'",
  `connect-src 'self'${isDev ? " ws:" : ""}${adsense ? " https:" : ""}`,
  ...(adsense ? ["frame-src https:"] : []),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isTls ? ["upgrade-insecure-requests"] : []),
].join("; ");

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: [
    "@pressloom/content",
    "@pressloom/config",
    "@pressloom/database",
    "@pressloom/editorial-engine",
    "@pressloom/auth",
    "@pressloom/jobs",
    "@pressloom/model-router",
    "@pressloom/media",
    "@pressloom/social",
    "@pressloom/observability",
    "@pressloom/agent-generator",
  ],
  // Node-only server libraries: loaded at runtime, never bundled.
  serverExternalPackages: [
    "pg",
    "@prisma/adapter-pg",
    "@prisma/client",
    "pino",
    "pino-pretty",
    // BullMQ reads its Lua scripts from disk at runtime: it cannot be bundled.
    "bullmq",
    "ioredis",
    "pg-boss",
    "sharp",
    "@aws-sdk/client-s3",
  ],
  images: {
    remotePatterns: assetsOrigin ? [new URL(`${assetsOrigin}/**`)] : [],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          ...(isTls
            ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
            : []),
        ],
      },
    ];
  },
};

export default config;
