/** Test helpers (not exported by the package). */

export type Step = "ideas" | "score" | "write" | "critique" | "social" | "revise" | "other";

/** Which generator step a prompt belongs to, from the JSON shape it asks for. */
export function stepOf(user: string): Step {
  if (user.includes('{"ideas":')) return "ideas";
  if (user.includes('{"scores":')) return "score";
  if (user.includes('"verdict"')) return "critique";
  if (user.includes('{"facebook":')) return "social";
  const drafts = user.split('"headline":').length - 1;
  if (drafts >= 2) return "revise";
  if (drafts === 1) return "write";
  return "other";
}
