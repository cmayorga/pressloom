import type { z } from "zod";

/** The slice of a LangChain chat model the generator uses; fakes implement it in tests. */
export interface ChatLike {
  invoke(
    messages: [role: "system" | "user" | "assistant", content: string][],
    options?: { signal?: AbortSignal },
  ): Promise<{ content: unknown }>;
}

export class ModelOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModelOutputError";
  }
}

/** Text of a model reply: string content or the text parts of a multi-part reply. */
export function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((p) =>
        typeof p === "string"
          ? p
          : typeof p === "object" && p && "text" in p && typeof p.text === "string"
            ? p.text
            : "",
      )
      .join("");
  }
  return "";
}

/** Extracts the JSON object of a reply, ignoring reasoning blocks and Markdown fences. */
export function extractJson(text: string): unknown {
  const clean = text
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/```(?:json)?/g, "")
    .trim();
  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start === -1 || end <= start) throw new ModelOutputError("reply contains no JSON object");
  try {
    return JSON.parse(clean.slice(start, end + 1));
  } catch (e) {
    throw new ModelOutputError(`invalid JSON: ${(e as Error).message}`);
  }
}

/**
 * Asks for JSON and validates it with Zod. On a malformed or invalid reply the model gets
 * the error and one more chance (model output is data: it is never trusted unvalidated).
 */
export async function invokeJson<S extends z.ZodType>(
  model: ChatLike,
  system: string,
  user: string,
  schema: S,
  options: { signal?: AbortSignal; retries?: number } = {},
): Promise<z.infer<S>> {
  const messages: [role: "system" | "user" | "assistant", content: string][] = [
    ["system", system],
    ["user", user],
  ];
  const retries = options.retries ?? 1;
  let lastError = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    options.signal?.throwIfAborted();
    const reply = await model.invoke(messages, options.signal ? { signal: options.signal } : {});
    const text = contentToText(reply.content);
    try {
      const parsed = schema.safeParse(extractJson(text));
      if (parsed.success) return parsed.data;
      lastError = parsed.error.issues
        .slice(0, 6)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
    } catch (e) {
      lastError = (e as Error).message;
    }
    messages.push(
      ["assistant", text.replace(/<think>[\s\S]*?<\/think>/g, "").slice(0, 4000)],
      [
        "user",
        `Your reply does not match the required format: ${lastError}. Return ONLY the corrected JSON object, with no text around it.`,
      ],
    );
  }
  throw new ModelOutputError(`model output rejected after ${retries + 1} attempts: ${lastError}`);
}
