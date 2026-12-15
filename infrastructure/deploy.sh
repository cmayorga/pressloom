#!/usr/bin/env bash
# Deploys the checked-out code on the production server (run as the deploy user, from anywhere):
#   install → migrate → build → reload pm2. From a development machine:
#   git push prod main && ssh <deploy-user>@<server> pressloom/infrastructure/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_ENV=production

echo "== $(git log --oneline -1)"
corepack pnpm install --frozen-lockfile --prod=false
corepack pnpm --filter @pressloom/database db:deploy
NODE_OPTIONS=--max-old-space-size=2048 corepack pnpm --filter @pressloom/web build
pm2 startOrReload infrastructure/pm2/ecosystem.config.cjs --update-env
pm2 save
echo "== deployed"
