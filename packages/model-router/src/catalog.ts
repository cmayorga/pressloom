import { z } from "zod";

/** Subset of Nebius `GET /v1/models?verbose=true` we rely on. Unknown fields are ignored. */
const pricingSchema = z
  .object({
    prompt: z.coerce.number().optional(),
    completion: z.coerce.number().optional(),
    input_cache_read: z.coerce.number().optional(),
  })
  .partial();

const modelSchema = z.object({
  id: z.string(),
  context_length: z.number().optional(),
  architecture: z.object({ modality: z.string().optional() }).partial().optional(),
  pricing: pricingSchema.optional(),
});

const listSchema = z.object({ data: z.array(modelSchema) });

export interface ModelInfo {
  id: string;
  contextLength?: number;
  /** Input modality, e.g. "text+image->text". */
  modality?: string;
  vision: boolean;
  embedding: boolean;
  /** USD per token. */
  pricePerInputToken?: number;
  pricePerOutputToken?: number;
}

export function parseCatalog(json: unknown): ModelInfo[] {
  return listSchema.parse(json).data.map((m) => {
    const modality = m.architecture?.modality;
    return {
      id: m.id,
      ...(m.context_length !== undefined && { contextLength: m.context_length }),
      ...(modality !== undefined && { modality }),
      vision: modality?.split("->")[0]?.includes("image") ?? false,
      embedding: modality?.endsWith("->embedding") ?? false,
      ...(m.pricing?.prompt !== undefined && { pricePerInputToken: m.pricing.prompt }),
      ...(m.pricing?.completion !== undefined && { pricePerOutputToken: m.pricing.completion }),
    };
  });
}

export async function fetchCatalog(
  baseURL: string,
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ModelInfo[]> {
  const res = await fetchImpl(`${baseURL.replace(/\/$/, "")}/models?verbose=true`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Nebius /models responded ${res.status}`);
  return parseCatalog(await res.json());
}

export function estimateCostUsd(
  info: ModelInfo | undefined,
  inputTokens: number,
  outputTokens: number,
): number | undefined {
  if (info?.pricePerInputToken === undefined || info.pricePerOutputToken === undefined) {
    return undefined;
  }
  return inputTokens * info.pricePerInputToken + outputTokens * info.pricePerOutputToken;
}
