import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

/** Business context propagated through jobs, agent runs and tool calls. */
export interface RunContext {
  correlationId: string;
  workflow?: string;
  agent?: string;
  batchId?: string;
  articleId?: string;
  jobId?: string;
}

const storage = new AsyncLocalStorage<RunContext>();

export function withRunContext<T>(ctx: Partial<RunContext>, fn: () => T): T {
  const parent = storage.getStore();
  const merged: RunContext = {
    ...parent,
    ...ctx,
    correlationId: ctx.correlationId ?? parent?.correlationId ?? randomUUID(),
  };
  return storage.run(merged, fn);
}

export function currentRunContext(): RunContext | undefined {
  return storage.getStore();
}
