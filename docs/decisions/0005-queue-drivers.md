# ADR-0005: Job queues on PostgreSQL or Redis

## Decision

`packages/jobs` exposes a small `JobBackend` interface (`add`, `work`, `schedule`, `pending`, `close`) with two drivers:

- `postgres`: pg-boss, in a `pgboss` schema of the main database;
- `redis`: BullMQ.

`QUEUE_DRIVER` selects one. When it is unset, Redis is used if `REDIS_URL` is set, and PostgreSQL otherwise. Retry, backoff and retention policies are declared once per queue (`QUEUE_POLICIES`) and mapped to each driver.

## Why

- A small site should need nothing but PostgreSQL: one fewer service to run, back up and secure.
- Installations that already run Redis keep BullMQ and its tooling.
- Local development and tests can run with an embedded PostgreSQL, without Docker.

## Consequences

- Only the features both drivers support are used: job ids for deduplication, cron and fixed-interval schedules, retries with backoff, concurrency per queue.
- The health check only requires Redis when the queues run on it.
