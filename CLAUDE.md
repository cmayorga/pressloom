# Pressloom — guide for coding agents

Pressloom is a platform for autonomous news sites: a fixed pipeline of language models writes candidate stories, a human editor approves them in a dashboard, and the site publishes and monetises them. Read [`README.md`](README.md) and [`docs/architecture.md`](docs/architecture.md) before a large change, and the records in [`docs/decisions/`](docs/decisions) before changing a rule they describe.

## Architecture rules

- The generator (`agents/generator`) is a fixed LangGraph flow. It only creates candidates, through `createCandidate`. **No model approves or publishes:** a person approves in the dashboard.
- Everything with external side effects is a deterministic, idempotent worker in `workers/*`, fed by the transactional outbox. Queues go through `packages/jobs` (pg-boss or BullMQ), never a driver directly.
- Transitions are validated in `packages/editorial-engine` (`ARTICLE_MACHINE` and gates). The publisher re-checks the gates.
- Models never access Prisma or SQL: their output is validated with Zod and passed to typed domain services.
- Site-specific choices (brand, languages, sections, prompts, wording, legal texts) live in the site profile, `site/` (`@pressloom/site`). Platform code must not hard-code them.
- Social networks are connectors (`packages/social/src/connectors.ts`); the posting flow stays network-agnostic.
- Without real credentials, an integration reports `NOT_CONFIGURED`; it is never simulated.

## How to work

- pnpm monorepo, strict TypeScript, Zod at every boundary.
- After every significant change: `pnpm lint && pnpm typecheck && pnpm test`. With a database (`pnpm services:embedded`), also `pnpm test:int`.
- Tests must not depend on the example site's texts or section keys: read them from `@pressloom/site`.
- Documentation, code comments, logs and error messages are in English. User-facing text comes from the site profile (public site) or the dashboard dictionaries (`apps/web/src/lib/admin/i18n.ts`).
- Anything that calls a paid API (`pnpm generate`, `pnpm images`, headline or social suggestions) costs money: do not run it without the user's explicit approval.
