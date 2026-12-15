# ADR-0002: A fixed generation pipeline; only a person approves

## Decision

The generator is a fixed LangGraph graph (brainstorm → rate → draft → review → social → save), not an autonomous agent with tools. Its only write is `createCandidate`. No model can approve, schedule or publish a story: those transitions are reserved to human editors (and to the publisher worker for stories an editor scheduled).

## Why

- A fixed graph is predictable in cost, latency and behaviour, and each step can be tested with a fake model.
- The editorial risk of generated content (real people, tragedies, defamation) needs a human decision before anything goes public.

## Consequences

- Throughput is bounded by the editor's time; the dashboard has bulk actions (approve all, publish all) to keep that cheap.
- Rejections carry a reason, which the next batches read, so the editor's judgement feeds back into generation.
