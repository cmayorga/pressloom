# ADR-0001: pnpm + Turborepo monorepo, strict TypeScript, Zod

## Decision

One repository with pnpm workspaces and Turborepo: apps (`web`, `api`), the generator agent, the workers, shared packages and the site profile. Strict TypeScript everywhere, ES modules, and Zod at every boundary (environment, forms, model output, job payloads).

## Why

- The web app, the workers and the generator share the domain model (state machine, gates, schema). A monorepo keeps one version of it.
- Strict types and runtime validation catch the two most common failures early: a misconfigured environment and malformed model output.

## Consequences

- `pnpm lint && pnpm typecheck && pnpm test` is the definition of a green change.
- A package boundary is a dependency in `package.json`; circular dependencies are not allowed.
