/**
 * Who requests an action. Encoded as "<type>:<id>" in events and audit rows.
 * - agent: the editorial deepagent (or one of its subagents) through a tool
 * - worker: a deterministic worker (publisher, maintenance...)
 * - user: a human operator from the admin panel
 * - system: migrations, seeds, scheduled maintenance
 */
export type ActorType = "agent" | "worker" | "user" | "system";

export interface Actor {
  type: ActorType;
  id: string;
}

export const actorToString = (a: Actor): string => `${a.type}:${a.id}`;

export function parseActor(value: string): Actor {
  const [type, ...rest] = value.split(":");
  const id = rest.join(":");
  if (!id || !["agent", "worker", "user", "system"].includes(type ?? "")) {
    throw new Error(`Invalid actor "${value}"`);
  }
  return { type: type as ActorType, id };
}
