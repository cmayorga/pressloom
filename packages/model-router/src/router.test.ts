import { describe, expect, it } from "vitest";
import { envSchema, NotConfiguredError } from "@pressloom/config";
import { estimateCostUsd, parseCatalog } from "./catalog.ts";
import { modelIdFor } from "./profiles.ts";
import { ModelRouter } from "./router.ts";

const catalogJson = {
  data: [
    {
      id: "chat-a",
      context_length: 1000,
      architecture: { modality: "text->text" },
      pricing: { prompt: "0.000001", completion: "0.000002" },
    },
    { id: "vision-b", architecture: { modality: "text+image->text" } },
    { id: "embed-c", architecture: { modality: "text->embedding" } },
  ],
};

const fakeFetch = (async () =>
  new Response(JSON.stringify(catalogJson), { status: 200 })) as unknown as typeof fetch;

describe("catalog", () => {
  it("derives capabilities and prices", () => {
    const [a, b, c] = parseCatalog(catalogJson);
    expect(a).toMatchObject({ vision: false, embedding: false, pricePerInputToken: 0.000001 });
    expect(b?.vision).toBe(true);
    expect(c?.embedding).toBe(true);
    expect(estimateCostUsd(a, 1000, 500)).toBeCloseTo(0.002);
    expect(estimateCostUsd(b, 1000, 500)).toBeUndefined();
  });
});

describe("profiles", () => {
  it("falls back to the default model only for chat profiles", () => {
    const env = envSchema.parse({ NEBIUS_DEFAULT_MODEL: "chat-a" });
    expect(modelIdFor(env, "WRITING")).toBe("chat-a");
    expect(modelIdFor(env, "EMBEDDING")).toBeUndefined();
  });
});

describe("ModelRouter", () => {
  it("throws NotConfiguredError without an API key", () => {
    const router = new ModelRouter(envSchema.parse({ NEBIUS_DEFAULT_MODEL: "chat-a" }));
    expect(() => router.chat("FAST")).toThrow(NotConfiguredError);
  });

  it("reports health per profile against the catalog", async () => {
    const env = envSchema.parse({
      NEBIUS_API_KEY: "k",
      NEBIUS_FAST_MODEL: "chat-a",
      NEBIUS_REASONING_MODEL: "missing-model",
      NEBIUS_MULTIMODAL_MODEL: "chat-a",
      NEBIUS_EMBEDDING_MODEL: "embed-c",
    });
    const health = await new ModelRouter(env, { fetchImpl: fakeFetch }).health();
    expect(health.FAST).toEqual({ status: "OK", model: "chat-a" });
    expect(health.REASONING).toEqual({ status: "MODEL_NOT_FOUND", model: "missing-model" });
    expect(health.WRITING.status).toBe("NOT_CONFIGURED");
    expect(health.MULTIMODAL.status).toBe("INCOMPATIBLE");
    expect(health.EMBEDDING).toEqual({ status: "OK", model: "embed-c" });
    expect(health.RERANKING.status).toBe("NOT_CONFIGURED");
  });

  it("marks profiles NO_ACCESS when the probe is rejected", async () => {
    const probingFetch = (async (url: string | URL) =>
      String(url).includes("/models")
        ? new Response(JSON.stringify(catalogJson), { status: 200 })
        : new Response(JSON.stringify({ error: { message: "no access" } }), {
            status: 403,
          })) as unknown as typeof fetch;
    const env = envSchema.parse({ NEBIUS_API_KEY: "k", NEBIUS_FAST_MODEL: "chat-a" });
    const health = await new ModelRouter(env, { fetchImpl: probingFetch }).health({ probe: true });
    expect(health.FAST).toEqual({ status: "NO_ACCESS", model: "chat-a", reason: "403 no access" });
  });

  it("refuses vision tasks on text-only models once the catalog is loaded", async () => {
    const env = envSchema.parse({ NEBIUS_API_KEY: "k", NEBIUS_FAST_MODEL: "chat-a" });
    const router = new ModelRouter(env, { fetchImpl: fakeFetch });
    await router.loadCatalog();
    expect(() => router.chat("FAST", { needsVision: true })).toThrow(/does not accept images/);
  });
});
