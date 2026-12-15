# ADR-0003: The article state machine and deterministic gates

## Decision

Every story follows `ARTICLE_MACHINE` (`packages/editorial-engine`): `CANDIDATE`, `APPROVED`, `SCHEDULED`, `PUBLISHED`, `UNPUBLISHED`, `REJECTED`, with the allowed transitions and actors listed explicitly. Every transition runs pure, deterministic gates: content limits, languages, banned expressions, blocklist, image policy, section and schedule. The publisher runs them again right before publishing.

The thresholds come from a versioned editorial configuration stored in the database; only one version is active, and models cannot change it.

## Why

- Rules in code are auditable and testable; rules in prompts are not.
- Re-checking at publication time catches changes made after approval (an edited text, a deactivated section, a new blocklist entry).

## Consequences

- Every requested transition, allowed or not, is recorded in `editorial_events` with its gate results.
- Gate messages are shown to the editor as they are, so they must be clear sentences.
