import type { Env } from "@pressloom/config";

export const CHAT_PROFILES = ["FAST", "REASONING", "WRITING", "MULTIMODAL"] as const;
export type ChatProfile = (typeof CHAT_PROFILES)[number];
export type ModelProfile = ChatProfile | "EMBEDDING" | "RERANKING";

const ENV_KEY: Record<ModelProfile, keyof Env> = {
  FAST: "NEBIUS_FAST_MODEL",
  REASONING: "NEBIUS_REASONING_MODEL",
  WRITING: "NEBIUS_WRITING_MODEL",
  MULTIMODAL: "NEBIUS_MULTIMODAL_MODEL",
  EMBEDDING: "NEBIUS_EMBEDDING_MODEL",
  RERANKING: "NEBIUS_RERANKING_MODEL",
};

/**
 * Model id configured for a profile. Chat profiles fall back to NEBIUS_DEFAULT_MODEL;
 * embedding and reranking never fall back (a chat model cannot do either).
 */
export function modelIdFor(env: Env, profile: ModelProfile): string | undefined {
  const explicit = env[ENV_KEY[profile]] as string | undefined;
  if (explicit) return explicit;
  if (profile === "EMBEDDING" || profile === "RERANKING") return undefined;
  return env.NEBIUS_DEFAULT_MODEL;
}
