# Data model

Source of truth: `packages/database/prisma/schema.prisma`. Conventions:

- snake_case tables and columns;
- UUID ids, except the Better Auth tables;
- soft deletion with `deleted_at` where it applies.

## Migrations

| Migration                     | Content                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------- |
| `20261205000000_init`         | The editorial schema, plus hand-written SQL (below)                               |
| `20261206000000_social_kit`   | Social copy per translation: `social_hook`, `social_comment`, `instagram_caption` |
| `20261207000000_social_posts` | `social_posts`: one row per story and network, with status and metrics            |
| `20261215000000_english`      | Adds `en` to the `Language` enum and reserves the English legal slugs             |

The pg-boss job queues (with `QUEUE_DRIVER=postgres`) live in their own `pgboss` schema, which pg-boss creates and migrates itself.

SQL that Prisma cannot express:

- `editorial_configurations_single_active_idx`: a partial unique index `WHERE active`, so only one configuration is active.
- CHECKs:
  - `humor_score` and `risk_score` are in [0, 1];
  - a `PUBLISHED` article has `published_at`, and a `SCHEDULED` one has `scheduled_at`;
  - `revision >= 1`;
  - a section is not its own parent.
- `section_translations_slug_not_reserved`: a section slug cannot take a fixed route. Keep it in sync with `RESERVED_SEGMENTS` (`packages/content/src/paths.ts`).

## Editorial model

```text
Section (tree: parent_id) ─┬─ SectionTranslation (slug unique per language across the tree)
                           └─ Article (status, humor_score, risk_score, generation, rejection_reason,
                                │       reviewed_by/at, scheduled_at, published_at)
GenerationBatch ────────────────┤ (batch_id)
                                ├─ ArticleTranslation (headline, slug, dek, body, SEO, social copy; unique per language)
                                │    └─ ArticleRevision (snapshot of every edit)
                                ├─ ArticleMedia (HERO/INLINE, alt_text per language) ── MediaAsset (GENERATED/UPLOADED, prompt, seed)
                                ├─ PublicationEvent (idempotency_key)
                                └─ SocialPost (network, status, external id, comment, permalink, metrics)
EditorialEvent (every requested transition, allowed or not, with its gates)
EditorialConfiguration (versioned, one active) · BlockedEntity (PERSON/TERM)
AgentRun · ModelUsage (cost per call) · AuditLog · OutboxEvent
User · Session · Account · Verification (Better Auth)
```

## Languages

`enum Language { es en }`. A new language is `ALTER TYPE "Language" ADD VALUE '<code>'` in a migration plus new `*_translations` rows; no table changes. See [`site-profile.md`](site-profile.md).

## Commands

```bash
pnpm db:migrate                               # create and apply migrations (development)
pnpm --filter @pressloom/database db:deploy   # apply migrations (production)
pnpm db:seed                                  # sections and editorial configuration from the site profile
pnpm db:test:prepare                          # migrations on TEST_DATABASE_URL
pnpm db:seed:demo                             # the site's demo stories, published (development only)
```
