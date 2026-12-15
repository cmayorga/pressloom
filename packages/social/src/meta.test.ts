import { describe, expect, it } from "vitest";
import { envSchema, NotConfiguredError } from "@pressloom/config";
import { GraphError, type FetchLike } from "./graph.ts";
import { createMetaPublisher } from "./meta.ts";
import { isPublicUrl, linkComment } from "./urls.ts";

const env = (extra: Record<string, string> = {}) =>
  envSchema.parse({
    META_ACCESS_TOKEN: "SYSTEM-TOKEN",
    META_PAGE_ID: "111",
    META_IG_USER_ID: "222",
    META_GRAPH_VERSION: "v24.0",
    ...extra,
  });

interface Call {
  method: string;
  path: string;
  params: Record<string, string>;
}

/** Fake Graph API: answers by "METHOD path" and records every call. */
function fakeGraph(routes: Record<string, unknown | ((c: Call) => unknown)>) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const u = new URL(url);
    const method = init?.method ?? "GET";
    const params: Record<string, string> = Object.fromEntries(u.searchParams);
    if (init?.body instanceof FormData) {
      for (const [k, v] of init.body.entries()) params[k] = typeof v === "string" ? v : "<blob>";
    }
    const path = u.pathname.replace(/^\/v24\.0\//, "");
    const call = { method, path, params };
    calls.push(call);
    const route = routes[`${method} ${path}`];
    if (route === undefined) {
      return Response.json(
        { error: { message: `no route ${method} ${path}`, code: 100 } },
        { status: 400 },
      );
    }
    const body = typeof route === "function" ? (route as (c: Call) => unknown)(call) : route;
    if (body instanceof Response) return body;
    return Response.json(body);
  };
  return { fetch, calls };
}

describe("Meta publisher", () => {
  it("posts the photo as the page and comments with the link", async () => {
    const g = fakeGraph({
      "GET 111": { access_token: "PAGE-TOKEN" },
      "POST 111/photos": { id: "999", post_id: "111_555" },
      "POST 111_555/comments": { id: "c1" },
    });
    const meta = createMetaPublisher(env(), { fetch: g.fetch });
    const { postId } = await meta.publishFacebook({
      image: Buffer.from("jpg"),
      message: "Gancho…",
    });
    const { commentId } = await meta.commentFacebook(
      postId,
      linkComment("https://news.example.com/x"),
    );
    expect([postId, commentId]).toEqual(["111_555", "c1"]);
    const photo = g.calls.find((c) => c.path === "111/photos");
    expect(photo?.params).toMatchObject({
      message: "Gancho…",
      source: "<blob>",
      access_token: "PAGE-TOKEN",
    });
    // The page token is fetched once and reused.
    expect(g.calls.filter((c) => c.path === "111")).toHaveLength(1);
  });

  it("waits for the Instagram container before publishing it", async () => {
    let checks = 0;
    const g = fakeGraph({
      "GET 111": { access_token: "PAGE-TOKEN" },
      "POST 222/media": { id: "cont" },
      "GET cont": () => ({ status_code: ++checks < 2 ? "IN_PROGRESS" : "FINISHED" }),
      "POST 222/media_publish": { id: "m1" },
    });
    const meta = createMetaPublisher(env(), { fetch: g.fetch, pollMs: 0 });
    const out = await meta.publishInstagram({
      imageUrl: "https://news.example.com/i.jpg",
      caption: "Hola",
    });
    expect(out.mediaId).toBe("m1");
    expect(g.calls.find((c) => c.path === "222/media")?.params).toMatchObject({
      image_url: "https://news.example.com/i.jpg",
      caption: "Hola",
    });
  });

  it("is NOT_CONFIGURED without credentials and never calls Meta", async () => {
    const g = fakeGraph({});
    const meta = createMetaPublisher(envSchema.parse({}), { fetch: g.fetch });
    await expect(meta.publishFacebook({ image: Buffer.from(""), message: "x" })).rejects.toThrow(
      NotConfiguredError,
    );
    const noIg = createMetaPublisher(env({ META_IG_USER_ID: "" }), { fetch: g.fetch });
    await expect(
      noIg.publishInstagram({ imageUrl: "https://a.es/i", caption: "x" }),
    ).rejects.toThrow(NotConfiguredError);
    expect(g.calls).toEqual([]);
  });

  it("turns Graph errors into GraphError without leaking the token", async () => {
    const g = fakeGraph({
      "GET 111": Response.json(
        { error: { message: "Invalid token SYSTEM-TOKEN", code: 190 } },
        { status: 401 },
      ),
    });
    const meta = createMetaPublisher(env(), { fetch: g.fetch });
    const err = await meta.commentFacebook("p", "x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GraphError);
    expect((err as GraphError).code).toBe(190);
    expect((err as Error).message).not.toContain("SYSTEM-TOKEN");
  });

  it("collects counters and skips metrics Meta no longer offers", async () => {
    const g = fakeGraph({
      "GET 111": { access_token: "PAGE-TOKEN" },
      "GET 111_5": {
        reactions: { summary: { total_count: 7 } },
        comments: { summary: { total_count: 2 } },
        shares: { count: 3 },
      },
      "GET 111_5/insights": (c: Call) =>
        c.params.metric === "post_impressions_unique"
          ? { data: [{ name: "post_impressions_unique", values: [{ value: 420 }] }] }
          : Response.json({ error: { message: "invalid metric", code: 100 } }, { status: 400 }),
    });
    const meta = createMetaPublisher(env(), { fetch: g.fetch });
    expect(await meta.metrics("FACEBOOK", "111_5")).toEqual({
      reactions: 7,
      comments: 2,
      shares: 3,
      reach: 420,
    });
  });
});

describe("isPublicUrl", () => {
  it("only accepts public HTTPS addresses", () => {
    expect(isPublicUrl("https://news.example.com/es/a/b")).toBe(true);
    for (const bad of [
      "http://news.example.com",
      "https://localhost:3000",
      "https://127.0.0.1/x",
      "https://192.168.1.10",
      "https://pressloom.test",
      "https://intranet",
      "nada",
    ]) {
      expect(isPublicUrl(bad), bad).toBe(false);
    }
  });
});
