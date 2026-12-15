# Architecture decision records

Each record states one decision, why it was taken and what it costs. Records are not rewritten: a decision that changes gets a new record that supersedes the old one.

| ADR                                               | Decision                                            |
| ------------------------------------------------- | --------------------------------------------------- |
| [0001](0001-monorepo-and-toolchain.md)            | pnpm + Turborepo monorepo, strict TypeScript, Zod   |
| [0002](0002-fixed-pipeline-and-human-approval.md) | A fixed generation pipeline; only a person approves |
| [0003](0003-state-machine-and-gates.md)           | The article state machine and deterministic gates   |
| [0004](0004-outbox-and-idempotent-workers.md)     | Transactional outbox and idempotent workers         |
| [0005](0005-queue-drivers.md)                     | Job queues on PostgreSQL or Redis                   |
| [0006](0006-site-profiles.md)                     | Everything site-specific lives in a site profile    |
| [0007](0007-model-providers-and-cost-controls.md) | Pay-per-use model providers and cost controls       |
| [0008](0008-social-connectors.md)                 | Social networks as connectors                       |
