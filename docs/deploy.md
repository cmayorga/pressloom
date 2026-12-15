# Production deployment

A single Linux server (Debian 12) behind Apache with certbot. Everything runs as one unprivileged
user, called `<deploy-user>` below; `<server>` is the server's hostname or address.

| Piece         | Where                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| Code          | `~/pressloom` (a git repository; updated with `git push prod main`)                                       |
| Configuration | `~/pressloom/.env` (mode 600, outside git)                                                                |
| Images        | `~/pressloom-data/media` (`MEDIA_STORAGE=local`)                                                          |
| Database      | Local PostgreSQL 15, database `pressloom`, role `<deploy-user>` over the Unix socket (peer auth)          |
| Queues        | PostgreSQL (`QUEUE_DRIVER=postgres`), or a local Redis with `QUEUE_DRIVER=redis`                          |
| Processes     | pm2: `pressloom-web` (127.0.0.1:3060) and `pressloom-workers` (`infrastructure/pm2/ecosystem.config.cjs`) |
| Public site   | Apache virtual host → reverse proxy to 127.0.0.1:3060; certificate from certbot                           |

## First install (once)

1. As root: install Node.js 22+ (with corepack), PostgreSQL 15+, pm2 and, only for
   `QUEUE_DRIVER=redis`, Redis; create the user and the database (`createdb -O <deploy-user> pressloom`).
2. As the deploy user: create a bare clone or a regular clone in `~/pressloom` with
   `git config receive.denyCurrentBranch updateInstead`, so a `git push` updates the working tree.
3. Write `~/pressloom/.env` from `.env.example` (production values, `chmod 600`).
4. Run `infrastructure/deploy.sh`, then `corepack pnpm editor:create <email> "<name>"`.
5. As root: an Apache virtual host proxying to `127.0.0.1:3060`, `certbot --apache`, and
   `pm2 startup` for the deploy user so the processes come back after a reboot.

## Deploying a new version

From the development machine, with a git remote `prod` pointing at
`<deploy-user>@<server>:pressloom`:

```bash
git push origin main && git push prod main
ssh <deploy-user>@<server> pressloom/infrastructure/deploy.sh
```

`deploy.sh` installs dependencies, applies migrations, builds the web app and reloads pm2.

## Operations

- Logs: `pm2 logs pressloom-web` / `pm2 logs pressloom-workers` (`LOG_LEVEL=warn` in production).
- Status: `pm2 ls`. Restart: `pm2 reload pressloom-web`.
- Check the Meta setup (read-only): `corepack pnpm social:check` in the code folder.
- If other applications share the server's pm2, touch only the `pressloom-*` processes by name and
  check `pm2 ls` before `pm2 save`.
