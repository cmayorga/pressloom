# ADR-0004: Transactional outbox and idempotent workers

## Decision

Every status change writes an `outbox_events` row in the same transaction. A relay in the dispatcher moves committed events to the job queue, and deterministic workers act on them. Every job is idempotent:

- job ids are derived from the story (`hero-<id>`, `social-<network>-<id>`);
- `publication_events` and `social_posts` have unique keys;
- a social post is claimed before the network is called.

## Why

- A side effect must never be lost when a process dies after the commit, nor done twice when a job is retried.
- Separating "decide" (a transaction) from "act" (a worker) keeps web requests fast and failures contained.

## Consequences

- Delivery is at least once; handlers must tolerate duplicates.
- A step whose outcome is unknown (for example, a network call interrupted mid-way) is not retried blindly: the editor confirms with "Retry".
