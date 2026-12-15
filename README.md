# Pressloom

**An open platform for autonomous news sites: AI writes, a human editor decides, ads pay.**

Pressloom runs a complete online newspaper whose stories are written by a fixed pipeline of language models. Every day it proposes a batch of candidate stories, each with a generated photo and social-media copy. A human editor reviews them in a dashboard and approves, schedules or rejects each one. The website publishes only what the editor approved. Published stories can also go out on social networks, by hand or automatically, and the site is monetised with display ads.

> **No model ever approves or publishes anything.** The generator can only create _candidates_. Every step after that is a human decision, enforced in code by a state machine and deterministic checks ("gates").

One codebase serves any number of sites. Everything that makes a site _that_ site lives in a single **site profile** package:

- the name, logo and colours;
- the editorial line and the prompts;
- the sections and their URLs;
- the languages of the site and of the dashboard;
- the image style and the legal texts.

The repository ships with an example site, _The Inkwell Courier_, a satirical newspaper in British English.

Today the generator writes **invented stories** (satire). The goal is to also support **real news**, researched by the models from the web and always approved by an editor before publication (see the [roadmap](#roadmap)).

---

## Contents

- [How it works](#how-it-works)
- [Site profiles](#site-profiles)
- [The generation pipeline and its prompts](#the-generation-pipeline-and-its-prompts)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Repository layout](#repository-layout)
- [Requirements](#requirements)
- [Installation (local development)](#installation-local-development)
- [Configuration](#configuration)
- [Everyday commands](#everyday-commands)
- [Costs](#costs)
- [Deployment](#deployment)
- [Roadmap](#roadmap)
- [Further documentation](#further-documentation)
- [License](#license)

---

## How it works

```
             ┌──────────────────────────── daily cron or "Another batch" button ─┐
             ▼                                                                    │
  ┌──────────────────────┐   candidates   ┌────────────────────┐   approve /  ┌───┴──────────────┐
  │  AI generator        │ ─────────────▶ │  Editor dashboard  │ ─ schedule ─▶│  Public website  │
  │  (LangGraph)         │  + hero image  │  /admin            │   / publish  │  /{lang}/...     │
  └──────────────────────┘                └────────────────────┘              └────────┬─────────┘
                                                                                       │ on publish
                                                                                       ▼
                                                                     Social networks (connectors)
```

Every story moves through a small state machine (`packages/editorial-engine`):

```
CANDIDATE ──approve──▶ APPROVED ──publish──▶ PUBLISHED ──unpublish──▶ UNPUBLISHED
    │                     │  ▲                  ▲
    │                     ▼  │                  │
    ├──schedule────────▶ SCHEDULED ──(time comes, worker)──┘
    └──reject──▶ REJECTED   (the reason is fed back into future batches)
```

- **Approve** means "this story is good to go". It runs the gates and moves the story to the dashboard's _Ready to go_ list. It does not publish anything.
- **Publish** makes the story visible on the website at once. **Schedule** sets a date and time instead. A worker checks every minute, runs the gates again and publishes the stories that are due.
- **Gates** are deterministic checks run on every transition. They check that:
  - the story has an active section and a text in every active language;
  - it meets the length limits;
  - its humour and risk scores pass the configured thresholds;
  - it contains no blocked names or expressions;
  - it has an image, if the configuration requires one.
- **Social posting** only happens for a story that is already published on the website, and at most once per network.

Everything with an external side effect runs in deterministic **workers**: generation, images, scheduled publishing, social posts and metrics. The workers are idempotent and fed by a transactional **outbox**, so a retry never publishes or posts twice. The job queues run on **PostgreSQL** (pg-boss) or on **Redis** (BullMQ), so a small installation needs nothing but PostgreSQL.

---

## Site profiles

A site is the `site/` workspace package (`@pressloom/site`). It exports one object built with `defineSite()` from `@pressloom/config`, which validates it when it is loaded:

| Part of the profile                 | What it sets                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `name`, `wordmark`, `logo`, `theme` | Branding: the masthead, the colours of the site, the dashboard and the share images             |
| `languages`, `adminLanguage`        | The languages the site is published in, its default language, and the language of the dashboard |
| `intlLocale`, `timeZone`            | Date formatting and the newsroom's time zone                                                    |
| `copy`                              | Per-language voice: tagline, home title, byline, satire disclaimer, image labels                |
| `sections`                          | The section tree (menu and submenus) with a name and URL slug per language                      |
| `prompts`                           | The editorial line and every prompt of the pipeline                                             |
| `social`                            | Network-specific wording, such as the link comment on Facebook                                  |
| `images`                            | The house photo style added to every image prompt                                               |
| `legalSlugs` and `site/src/legal/`  | Localised URLs and texts of the legal notice, privacy and cookie pages                          |
| `demo`                              | Sample stories for `pnpm db:seed:demo`, so a new site can be seen without calling any model     |

To start a new site, edit the files in [`site/src/`](site/src), or replace the folder with your own package of the same name. Nothing else in the repository needs to change. [`docs/site-profile.md`](docs/site-profile.md) walks through it.

---

## The generation pipeline and its prompts

The generator is a fixed [LangGraph](https://langchain-ai.github.io/langgraphjs/) graph, not a free-roaming agent. The graph lives in [`agents/generator/src/graph.ts`](agents/generator/src/graph.ts). **All of its prompts come from the site profile**: the example site's prompts are in [`site/src/prompts.ts`](site/src/prompts.ts).

| Prompt (in `SitePrompts`) | Used for                                                      |
| ------------------------- | ------------------------------------------------------------- |
| `system`                  | The editorial line, shared by every step                      |
| `ideas`, `score`          | Proposing ideas and rating them                               |
| `write`                   | Writing a story                                               |
| `critique`, `revise`      | The editor-in-chief review and the single rewrite             |
| `social`                  | The Facebook hook post and the Instagram caption              |
| `headlines`               | Alternative headlines, asked for on demand from the dashboard |
| `realPersonIssue`         | The message used when the review flags a possible real person |

Every prompt asks for JSON. Each answer is validated with Zod, and the model is asked again once if the answer does not match.

### Steps of a batch

```
brainstorm ──▶ rate ──▶ draft ──▶ review (+ one revision) ──▶ social ──▶ save
```

1. **brainstorm** (writing model). Proposes `ideasPerRun` ideas (15 by default), spread across the sections, each with a working headline and a one- or two-sentence premise. The prompt also lists recent headlines, so jokes are not repeated. It lists the stories the editor rejected too, with the editor's reasons, so the model learns from them.
2. **rate** (reasoning model). Scores every idea from 0 to 1 on **humour** (would a reader share it or tag a friend?) and on **risk**:
   - real people, places or companies;
   - real tragedies, minors or illness;
   - hate against any group.

   Ideas below `minHumorScore` or above `maxRiskScore` are dropped. The best `candidatesPerDay` ideas move on, with the sections kept varied.

3. **draft** (writing model). Writes each story as JSON:
   - `headline`, `dek` and `body`;
   - `keywords`, `seoTitle` and `metaDescription`;
   - `imagePrompt`, in English, describing the scene for the photo;
   - `imageAlt`, the alt text in the site's language.
4. **review** (reasoning model). A strict editor-in-chief pass:
   - Is it actually funny?
   - Does any real person, company or place appear?
   - Does it cross a red line?
   - Are there errors or filler?

   The verdict is `ok`, `revise` or `discard`. A story marked `revise` gets **one** rewrite, with the problems listed.

5. **social** (writing model). Writes the Facebook hook post and the Instagram caption. The hook post tells the start of the story and stops just before the punchline; the link goes in the first comment.
6. **save**. Stores each story as a `CANDIDATE` through the editorial engine (`createCandidate`). The model never touches the database. A hero-image job is then queued for each new candidate.

Every model call is logged with its tokens and cost. A **budget guard** stops the batch if it goes over `GENERATION_JOB_CAP_USD` or the daily `DAILY_BUDGET_USD`.

### The example editorial line (summarised)

- **Topics.** Everyday life today, pushed into crime or absurdity. Examples: the residents' group chat, the landlord, remote work, dating apps, budget airlines, influencers, the AI that gets everything wrong, the tax office, in-laws at Christmas.
- **Settings.** Mostly urban and current: cities, offices, the internet, airports, courts, invented parties and town halls.
- **Tone.** Dark, cheeky humour. The joke comes from the contrast between a solemn news tone and ridiculous facts.
- **Always fiction.** Every person, small town, company, app, brand and institution is invented. No real people, ever.
- **Red lines.** Never real tragedies, never minors, never mocking illness, and no hate against any group.

The red lines are enforced three times: in the prompts, in the deterministic gates (blocklist and risk threshold) and by the human editor.

### Images

Each candidate gets one hero image from a **RunPod public endpoint** (`z-image-turbo` by default, about $0.005 per image). The scene written by the model is combined with the site's house style. The images are then cropped and converted with `sharp`, and stored on the local disk or in Cloudflare R2. The site labels every image as AI-generated.

### Changing what gets written

- **Tone and topics:** edit `site/src/prompts.ts`, then bump its `VERSION`. Each candidate records the prompt version that produced it.
- **How many stories and how strict the filters are:** the editorial configuration stored in the database. It holds `candidatesPerDay`, `ideasPerRun`, `minHumorScore`, `maxRiskScore` and the length limits. The defaults are in `packages/config/src/editorial.ts` and are written by `pnpm db:seed`.
- **Sections:** `site/src/sections.ts`.
- **Targeted batches:** `pnpm generate -- --sections crime,dating --n 4` writes candidates for the given sections only, for example to fill empty ones.
- **Feedback loop:** rejecting a story with a reason feeds that reason into the next batches.

---

## Features

- **Public website** (Next.js, `/{lang}/…`):
  - home, section and story pages, legal pages and a sitemap;
  - Open Graph share images;
  - a fast, mobile-first tabloid design that takes its colours from the site profile.
- **Editor dashboard** (`/admin`):
  - a tray of candidates, with **Approve all** and **Publish all** for bulk work;
  - per story: edit the text, change the section, schedule, or reject with a reason;
  - regenerate the image, optionally with your own scene;
  - ask the model for alternative headlines or social copy;
  - a "social kit" of ready-made images (square, portrait and story formats);
  - each story's social posts and their metrics.
- **Social networks as connectors**:
  - Facebook: a photo post, with the link in the first comment;
  - Instagram: an image post;
  - reach, views, likes and comments refreshed every 6 hours.

  A new network is one more connector (see [`packages/social/src/connectors.ts`](packages/social/src/connectors.ts)).

- **Ads**:
  - Google AdSense slots (in-article, sidebar, feed, anchor and recommended);
  - a generated `ads.txt`;
  - a placeholder mode for design work.
- **Multi-language by design**:
  - every text lives in a `*Translation` table;
  - routes are `/{lang}/…`, with localised section and legal URLs;
  - hreflang alternates are generated from the existing translations;
  - the dashboard has its own language (English and Spanish included).
- **Cost controls**: a cap per batch, a cap per image and a daily budget. Every model call is stored with its cost.
- **Runs anywhere**:
  - integrations without credentials report `NOT_CONFIGURED` and are never faked;
  - local development needs no Docker and no internet, thanks to an embedded PostgreSQL and demo content.

---

## Tech stack

| Area              | Choice                                                                           |
| ----------------- | -------------------------------------------------------------------------------- |
| Monorepo          | pnpm workspaces + Turborepo, strict TypeScript, Zod validation at every boundary |
| Web and dashboard | Next.js 16 (App Router, server actions)                                          |
| Auth              | Better Auth (email and password, editors only; public sign-up is closed)         |
| Database          | PostgreSQL 15+ via Prisma 7                                                      |
| Queues            | pg-boss on PostgreSQL, or BullMQ on Redis; transactional outbox                  |
| AI text           | LangChain / LangGraph against **Nebius Token Factory** (OpenAI-compatible)       |
| AI images         | **RunPod** public endpoints, paid per image                                      |
| Image processing  | sharp                                                                            |
| Social            | Meta Graph API (Facebook pages, Instagram professional accounts)                 |
| Observability     | pino logs, optional LangSmith tracing                                            |
| Tests             | Vitest (unit tests, and integration tests against a real database)               |

---

## Repository layout

```
site/                  The site profile (@pressloom/site): brand, prompts, sections, legal texts, demo
apps/
  web/                 Next.js: public site (/{lang}/...) and editor dashboard (/admin)
  api/                 Small Hono service: health checks (/health)
agents/
  generator/           The daily LangGraph pipeline (its prompts come from the site profile)
workers/
  dispatcher/          Workers: outbox relay, generation, images, scheduled publishing,
                       social posts and metrics; CLI scripts (generate, images)
packages/
  config/              Environment schema, editorial config, the site-profile types, integrations
  database/            Prisma schema, migrations and seed
  editorial-engine/    State machine, gates and editorial services (createCandidate, ...)
  model-router/        Nebius and RunPod clients, model profiles, usage and cost tracking
  media/               Image processing and storage (local disk or Cloudflare R2)
  content/             Read-side queries for the public site
  social/              Social connectors (Facebook and Instagram over the Meta Graph API)
  jobs/                Queue drivers (PostgreSQL or Redis), queue names and job payloads
  auth/                Better Auth setup and the editor:create script
  observability/       Logger
infrastructure/        Embedded PostgreSQL for development, Docker init, pm2 and deploy script
docs/                  Architecture, site profiles, data model, deployment and decisions
```

---

## Requirements

- **Node.js ≥ 22.12** (developed on Node 24).
- **pnpm 12.18** (`corepack enable`, or `npm i -g pnpm@12.18.0`).
- **PostgreSQL 15+**. For development, `pnpm services:embedded` starts one from npm, with no Docker and no internet. With Docker, `pnpm services:up` starts PostgreSQL and Redis instead.
- **Redis 7** is optional. It is only used with `QUEUE_DRIVER=redis`.

External accounts are all optional for running the code:

| Service                                                 | Needed for                        | Without it                              |
| ------------------------------------------------------- | --------------------------------- | --------------------------------------- |
| [Nebius Token Factory](https://tokenfactory.nebius.com) | Generating stories                | Generation reports `NOT_CONFIGURED`     |
| [RunPod](https://www.runpod.io)                         | Generating images                 | Candidates have no image                |
| Meta Business (system user token)                       | Posting to Facebook and Instagram | Social posting reports `NOT_CONFIGURED` |
| Google AdSense                                          | Ads                               | `ADS_MODE=off` or `placeholder`         |
| Cloudflare R2                                           | Image storage in the cloud        | `MEDIA_STORAGE=local`                   |
| LangSmith                                               | Tracing model calls               | No traces                               |

---

## Installation (local development)

```bash
# 1. Install dependencies
pnpm install

# 2. Create your environment file. The defaults work locally: PostgreSQL queues, local images.
cp .env.example .env
#    Set BETTER_AUTH_SECRET to a long random string (e.g. `openssl rand -base64 32`).
#    Add NEBIUS_API_KEY and RUNPOD_API_KEY only if you want to generate content.

# 3. Start PostgreSQL on 127.0.0.1:5433 (keep this terminal open)
pnpm services:embedded        # or, with Docker: pnpm services:up

# 4. In another terminal: create the schema, seed the sections and the editorial config
pnpm db:migrate
pnpm db:seed
pnpm db:seed:demo             # optional: six published sample stories, no model calls

# 5. Create your editor account (prints a one-time password)
pnpm editor:create you@example.com "Your Name"

# 6. Run the website and dashboard (http://localhost:3000, dashboard at /admin)
pnpm web

# 7. In another terminal, run the workers (generation, images, publishing, social)
pnpm workers
```

To get real content without waiting for the daily cron, run a batch by hand. **This calls paid APIs**: about $0.10 with images.

```bash
pnpm generate          # one batch of candidates now
pnpm images            # hero images for candidates that have none (if the worker is not running)
```

---

## Configuration

All configuration comes from one `.env` file at the repository root, validated with Zod at startup (`packages/config/src/env.ts`). [`.env.example`](.env.example) documents every variable.

| Group              | Variables                                                                            | Notes                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Environment        | `NODE_ENV`, `APP_ENV`, `APP_BASE_URL`                                                | `APP_BASE_URL` must be the public HTTPS URL in production (social links use it)                                                      |
| Text models        | `NEBIUS_*`                                                                           | One model id per profile: `WRITING` writes, `REASONING` scores and reviews; empty profiles fall back to `NEBIUS_DEFAULT_MODEL`       |
| Images             | `RUNPOD_*`, `IMAGE_JOB_CAP_USD`                                                      |                                                                                                                                      |
| Costs and schedule | `DAILY_BUDGET_USD`, `GENERATION_JOB_CAP_USD`, `GENERATION_CYCLE_CRON`, `SCHEDULE_TZ` |                                                                                                                                      |
| Data and queues    | `DATABASE_URL`, `TEST_DATABASE_URL`, `QUEUE_DRIVER`, `REDIS_URL`                     | `QUEUE_DRIVER=postgres` needs only PostgreSQL; the test database must be a different database                                        |
| Auth               | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`                                              |                                                                                                                                      |
| Storage            | `MEDIA_STORAGE` (`local` or `r2`), `MEDIA_LOCAL_DIR`, `R2_*`                         | `local` serves images from `/media`                                                                                                  |
| Ads                | `ADS_MODE`, `ADSENSE_*`, `ADS_TXT_EXTRA`, `ADS_IN_ARTICLE_EVERY`                     |                                                                                                                                      |
| Legal              | `LEGAL_*`                                                                            | The owner's details shown on the legal pages                                                                                         |
| Social             | `META_*`, `SOCIAL_AUTOPOST`                                                          | `SOCIAL_AUTOPOST=facebook,instagram` posts on publication; `pnpm social:check` verifies the token and finds the page and account ids |
| Tracing            | `LANGSMITH_*`                                                                        | Optional                                                                                                                             |

Never commit `.env`; it is git-ignored.

---

## Everyday commands

| Command                                        | What it does                                                                   |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| `pnpm web`                                     | Website and dashboard in development mode (port 3000)                          |
| `pnpm workers`                                 | All background workers                                                         |
| `pnpm generate [-- --sections a,b --n 4]`      | Run one generation batch now (optionally only for some sections, and how many) |
| `pnpm images [articleId...] [--force]`         | Generate hero images now                                                       |
| `pnpm editor:create <email> "<name>"`          | Create a dashboard editor                                                      |
| `pnpm editor:create <email> --reset`           | Give an editor a new password and sign them out everywhere                     |
| `pnpm social:check`                            | Read-only check of the Meta token, permissions, page and Instagram account     |
| `pnpm services:embedded`                       | Local PostgreSQL from npm (no Docker)                                          |
| `pnpm services:up` / `services:down`           | Local PostgreSQL and Redis in Docker                                           |
| `pnpm db:migrate` / `db:seed` / `db:seed:demo` | Database migrations, base seed, demo content                                   |
| `pnpm lint && pnpm typecheck && pnpm test`     | The checks to run after every change                                           |
| `pnpm test:int`                                | Integration tests against `TEST_DATABASE_URL`                                  |
| `pnpm build`                                   | Production build                                                               |

---

## Costs

Running a Pressloom site is pay-per-use, with no fixed AI costs. With the default models:

- **One batch of 4 candidates** (ideas, scoring, writing, review, social copy): about **$0.06–0.09** in text models.
- **One image:** about **$0.005**.
- **A daily batch every day:** roughly **$3–4 per month**.

Every model call is stored with its cost (`model_usage` table). Generation stops when a batch reaches `GENERATION_JOB_CAP_USD` or the day reaches `DAILY_BUDGET_USD`.

---

## Deployment

A site runs comfortably on one small Linux server, with no containers:

- a reverse proxy with TLS (Apache or nginx) in front of Next.js;
- **pm2** for two processes, the web and the workers (see [`infrastructure/pm2/ecosystem.config.cjs`](infrastructure/pm2/ecosystem.config.cjs));
- PostgreSQL on the same machine (Redis only with `QUEUE_DRIVER=redis`);
- images on the local disk (`MEDIA_STORAGE=local`) or in R2.

[`infrastructure/deploy.sh`](infrastructure/deploy.sh) installs dependencies, applies migrations, builds the web and reloads the pm2 processes. Step-by-step notes are in [`docs/deploy.md`](docs/deploy.md).

**Example deployment.** Pressloom powers [GOSSYRA](https://gossyra.com), a Spanish-language satirical newspaper. GOSSYRA is a private clone of this repository with its own site profile: Spanish site and dashboard, its own sections, prompts, image style and legal texts. It is deployed exactly as described in `docs/deploy.md`.

---

## Roadmap

- **Real news mode.** Next to satire, a mode where the models research current events on the web, cite their sources and draft factual stories. In this mode an editor's approval is mandatory, and the gates check sources and claims before anything can be published.
- **Video newscasts.** Short news videos with a generated presenter, built from the day's stories, for TikTok, Instagram Reels and YouTube Shorts.
- **More networks.** Connectors for LinkedIn, X, TikTok and YouTube, on the same connector interface as Facebook and Instagram.
- **More languages per site.** Generating each story in every active language, with translations reviewed in the dashboard.
- **Several sites per installation.** Serving more than one site profile from the same deployment.
- **More ad networks and analytics.** Networks beyond AdSense, and cookie-free reading statistics per story.
- **Removing social posts on withdrawal.** Deleting a story's posts from the networks that allow it when the story is withdrawn from the site.

---

## Further documentation

- [`docs/architecture.md`](docs/architecture.md): architecture overview and rules
- [`docs/site-profile.md`](docs/site-profile.md): creating and customising a site
- [`docs/database.md`](docs/database.md): data model and migrations
- [`docs/deploy.md`](docs/deploy.md): production deployment
- [`docs/decisions/`](docs/decisions): architecture decision records

---

## License

[MIT](LICENSE)
