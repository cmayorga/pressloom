// pm2 processes for the production server (one machine, behind Apache on :443).
// The web listens on 127.0.0.1:3060 only; Apache proxies news.example.com to it.
const { join } = require("node:path");

const root = join(__dirname, "..", "..");

module.exports = {
  apps: [
    {
      name: "pressloom-web",
      cwd: join(root, "apps", "web"),
      script: "node_modules/next/dist/bin/next",
      args: "start --port 3060 --hostname 127.0.0.1",
      env: { NODE_ENV: "production", LOG_LEVEL: "warn" },
      max_memory_restart: "1G",
      time: true,
    },
    {
      // Daily batch, images, scheduled publishing and social posts (BullMQ on local Redis).
      name: "pressloom-workers",
      cwd: join(root, "workers", "dispatcher"),
      script: "node_modules/tsx/dist/cli.mjs",
      args: "src/main.ts",
      env: { NODE_ENV: "production", LOG_LEVEL: "warn" },
      max_memory_restart: "1G",
      kill_timeout: 30000,
      time: true,
    },
  ],
};
