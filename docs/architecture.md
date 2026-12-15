# Architecture

## 1. Overview

A modular TypeScript monolith in a pnpm workspace. A fixed pipeline of language models proposes candidate stories, an editor decides in the dashboard, and deterministic workers do everything that has an external side effect. The site profile (`site/`) is the only place where one site differs from another.

```text
                       ┌──────────────────────── PostgreSQL ────────────────────────┐
                       │ sections · articles · translations · media · batches ·     │
                       │ editorial_events · config · blocklist · model_usage ·      │
                       │ social_posts · audit · outbox_events · (pg-boss queues)    │
                       └────▲──────────────────────▲───────────────────────▲─────────┘
            createCandidate │                      │ transitionArticle     │ reads
 ┌──────────────────┐ job   │                      │ editTranslation       │ (PUBLISHED only)
 │ workers/         ├──────►│ generator            │                       │
 │ dispatcher       │       │ LangGraph · Nebius   │  apps/web /admin ─────┘
 │ cron · outbox ·  │       └─► images             │  apps/web (public) ◄──┘
 │ publisher ·      │           RunPod             │
 │ social           │                              │
 └───────▲──────────┘                              │
         └──── job queues (pg-boss or BullMQ) ◄── outbox_events
                                                   ▲
                       site/ (@pressloom/site): brand, prompts, sections, languages, legal
```

## 2. Packages

| Package                     | Responsibility                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `site`                      | The site profile: brand, languages, sections, prompts, social wording, image style, legal texts, demo stories       |
| `packages/config`           | Env validated with Zod, the `NOT_CONFIGURED` state, versioned editorial configuration, site-profile types           |
| `packages/database`         | Prisma 7 schema, migrations, seed of sections and configuration                                                     |
| `packages/editorial-engine` | `ARTICLE_MACHINE`, pure gates, the `createCandidate`, `editTranslation` and `transitionArticle` services, demo seed |
| `packages/content`          | Public read model (home, sections, story, sitemap). `PUBLISHED` only                                                |
| `packages/model-router`     | Nebius text models (profiles, catalogue, cost per call) and the RunPod image adapter                                |
| `packages/media`            | Storage (R2 or local disk), image variants, share and social-kit images                                             |
| `packages/social`           | Social connectors and the Meta Graph API client                                                                     |
| `packages/jobs`             | Queue drivers (pg-boss or BullMQ), queue names, job payloads and the producer client                                |
| `packages/auth`             | Better Auth (dashboard editors)                                                                                     |
| `packages/observability`    | pino logger and run context                                                                                         |
| `agents/generator`          | The daily LangGraph pipeline                                                                                        |
| `apps/web`                  | Next.js public website and the `/admin` dashboard                                                                   |
| `apps/api`                  | Health checks (Hono)                                                                                                |
| `workers/dispatcher`        | Outbox relay, daily batch, images, scheduled publisher, social posts and metrics, daily budget                      |

## 3. Rules

1. **No model approves or publishes.** The generator only calls `createCandidate`. Approving is for a `user` or `system` actor; publishing for a `worker`, `user` or `system` actor (`ARTICLE_MACHINE`).
2. **Deterministic gates** run when a candidate is created and again on approval, scheduling and publication. The publisher re-checks them just before publishing.
3. **Transactional outbox** for every status change, so side effects (revalidating the site, social posts) are never lost or duplicated.
4. **Models never touch Prisma or SQL.** Their output is validated with Zod before it reaches a domain service.
5. **Without credentials, `NOT_CONFIGURED`.** A service is never simulated.
6. **Model output is data.** It is rendered as escaped text.
7. **Site-specific choices live in the site profile.** Platform code reads the brand, languages, sections, prompts and wording from `@pressloom/site`, never from literals.

## 4. Daily flow

1. At `GENERATION_CYCLE_CRON` in `SCHEDULE_TZ`, the dispatcher opens a `GenerationBatch` if the daily budget allows it.
2. The generator produces ideas, scores them, writes the best ones, reviews itself, prepares the image prompt and the social copy, and calls `createCandidate`.
3. A hero image is generated on RunPod for each new candidate, processed in `packages/media` and attached as `HERO`.
4. The editor reviews the tray in `/admin` and approves, schedules or rejects.
5. Every minute the publisher publishes the scheduled stories that are due. The website reads only `PUBLISHED` stories.
6. Social posting happens by hand from the dashboard, or automatically on publication for the networks listed in `SOCIAL_AUTOPOST`.

## 5. Job queues

`packages/jobs` hides the queue behind a `JobBackend` with two drivers:

- **postgres** (pg-boss, schema `pgboss` in `DATABASE_URL`): nothing to run besides PostgreSQL;
- **redis** (BullMQ): for installations that already run Redis.

`QUEUE_DRIVER` picks one; when it is unset, Redis is used if `REDIS_URL` is set, PostgreSQL otherwise. Producers (the dashboard, the outbox relay) and workers use the same interface: `add` with an optional job id for idempotency, `work`, `schedule` (cron or every N minutes) and `pending`.

## 6. Social connectors

`packages/social` defines a `SocialConnector` per network: its integration, the kit text it uses, how it posts (with resumable steps, such as Facebook's link comment), its permalink and its metrics. The social worker only talks to that interface, so idempotency, claims, retries and metrics are the same for every network. Adding a network means a connector plus a value in the `SocialNetwork` enum.

## 7. Internationalisation

- The platform's languages are the `Language` enum and `LANGUAGES` in `packages/config`.
- A site picks its active languages and its default one; every public route is `/{lang}/…`, with section and legal slugs per language.
- Texts live in `*Translation` tables; hreflang is generated from the existing translations.
- The public site's platform strings are per-language dictionaries in `apps/web/src/lib/i18n.ts`, merged with the site's own copy.
- The dashboard has its own language (`adminLanguage`), with dictionaries in `apps/web/src/lib/admin/i18n.ts`.
