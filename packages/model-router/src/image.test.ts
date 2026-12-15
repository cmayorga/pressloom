import { describe, expect, it } from "vitest";
import { envSchema, NotConfiguredError } from "@pressloom/config";
import { ImageGenerationError, ImageGenerator } from "./image.ts";
import { MemoryUsageSink } from "./usage.ts";

const env = envSchema.parse({ RUNPOD_API_KEY: "test-key" });
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

function fakeFetch(
  steps: Record<string, unknown[]>,
  calls: string[] = [],
  bodies: unknown[] = [],
): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (typeof init?.body === "string") bodies.push(JSON.parse(init.body));
    if (url.startsWith("https://image.runpod.ai/")) {
      return new Response(JPEG, { status: 200, headers: { "content-type": "image/jpeg" } });
    }
    const key = Object.keys(steps).find((k) => url.includes(k));
    const body = key ? steps[key]!.shift() : undefined;
    if (!body) return new Response(JSON.stringify({ error: "unexpected" }), { status: 500 });
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
}

describe("ImageGenerator", () => {
  it("is NOT_CONFIGURED without RUNPOD_API_KEY and never calls out", async () => {
    const calls: string[] = [];
    const gen = new ImageGenerator(envSchema.parse({}), { fetchImpl: fakeFetch({}, calls) });
    expect(gen.status()).toBe("NOT_CONFIGURED");
    await expect(gen.generate({ prompt: "un gato" })).rejects.toBeInstanceOf(NotConfiguredError);
    expect(calls).toEqual([]);
  });

  it("generates, downloads and records cost and seed", async () => {
    const sink = new MemoryUsageSink();
    const calls: string[] = [];
    const bodies: unknown[] = [];
    const gen = new ImageGenerator(env, {
      sink,
      fetchImpl: fakeFetch(
        {
          runsync: [
            {
              id: "j1",
              status: "COMPLETED",
              output: { result: "https://image.runpod.ai/x.jpg", cost: 0.0019 },
            },
          ],
        },
        calls,
        bodies,
      ),
    });
    const img = await gen.generate({ prompt: "un burro con boina", seed: 42 });
    expect(img).toMatchObject({
      seed: 42,
      aspect: "landscape",
      costUsd: 0.0019,
      model: "z-image-turbo",
    });
    expect(img.bytes.equals(JPEG)).toBe(true);
    expect(calls[0]).toBe("POST https://api.runpod.ai/v2/z-image-turbo/runsync");
    expect(bodies[0]).toEqual({
      input: { prompt: "un burro con boina", seed: 42, size: "1280*720", output_format: "jpeg" },
    });
    expect(sink.entries).toMatchObject([
      { provider: "runpod", profile: "IMAGE", ok: true, costUsd: 0.0019 },
    ]);
  });

  it("polls a queued job and estimates cost when RunPod omits it", async () => {
    const gen = new ImageGenerator(env, {
      pollIntervalMs: 1,
      fetchImpl: fakeFetch({
        runsync: [{ id: "j2", status: "IN_QUEUE" }],
        "status/j2": [
          { id: "j2", status: "IN_PROGRESS" },
          { id: "j2", status: "COMPLETED", output: { image_url: "https://image.runpod.ai/y.jpg" } },
        ],
      }),
    });
    const img = await gen.generate({ prompt: "un cura en patinete", aspect: "square" });
    expect(img.costUsd).toBe(0.005);
  });

  it("fails on a failed job and records the failure", async () => {
    const sink = new MemoryUsageSink();
    const gen = new ImageGenerator(env, {
      sink,
      fetchImpl: fakeFetch({
        runsync: [{ id: "j3", status: "FAILED", error: "width must be divisible by 64" }],
      }),
    });
    await expect(gen.generate({ prompt: "una cabra alcaldesa" })).rejects.toBeInstanceOf(
      ImageGenerationError,
    );
    expect(sink.entries[0]).toMatchObject({ ok: false });
  });

  it("maps the aspect to each endpoint's own size parameter", async () => {
    const inputs: Record<string, unknown> = {};
    for (const endpoint of ["p-image-t2i", "black-forest-labs-flux-1-schnell"]) {
      const bodies: unknown[] = [];
      const gen = new ImageGenerator(
        envSchema.parse({ RUNPOD_API_KEY: "k", RUNPOD_IMAGE_ENDPOINT: endpoint }),
        {
          fetchImpl: fakeFetch(
            {
              runsync: [
                {
                  id: "j",
                  status: "COMPLETED",
                  output: { result: "https://image.runpod.ai/z.jpg" },
                },
              ],
            },
            [],
            bodies,
          ),
        },
      );
      await gen.generate({ prompt: "un gato", aspect: "portrait", seed: 1 });
      inputs[endpoint] = (bodies[0] as { input: unknown }).input;
    }
    expect(inputs["p-image-t2i"]).toMatchObject({ aspect_ratio: "9:16" });
    expect(inputs["black-forest-labs-flux-1-schnell"]).toMatchObject({ width: 640, height: 1216 });
  });

  it("rejects an unknown aspect", async () => {
    const gen = new ImageGenerator(env, { fetchImpl: fakeFetch({}) });
    await expect(
      gen.generate({ prompt: "un gato", aspect: "panoramic" as "square" }),
    ).rejects.toThrow();
  });
});
