import { z } from "zod";
import { requireIntegration, type Env } from "@pressloom/config";
import { GraphClient, GraphError, type FetchLike } from "./graph.ts";

export type SocialNetworkName = "FACEBOOK" | "INSTAGRAM";
export type SocialMetrics = Record<string, number>;

/** What the social worker needs from Meta; the tests use a fake. */
export interface SocialPublisher {
  /** Photo post on the page with the hook as its text. Returns the feed post id. */
  publishFacebook(input: { image: Buffer; message: string }): Promise<{ postId: string }>;
  /** First comment (the link), written as the page. */
  commentFacebook(postId: string, message: string): Promise<{ commentId: string }>;
  /** Feed post on Instagram; Meta downloads the image from a public URL. */
  publishInstagram(input: { imageUrl: string; caption: string }): Promise<{ mediaId: string }>;
  permalink(network: SocialNetworkName, id: string): Promise<string | null>;
  /** Whatever counters Meta returns for the post; unknown metrics are skipped. */
  metrics(network: SocialNetworkName, id: string): Promise<SocialMetrics>;
}

const idOnly = z.object({ id: z.string() });
const photoResponse = z.object({ id: z.string(), post_id: z.string().optional() });
const pageToken = z.object({ access_token: z.string() });
const containerStatus = z.object({ status_code: z.string().optional() });
const permalinkResponse = z.object({
  permalink_url: z.string().optional(),
  permalink: z.string().optional(),
});
const summaryCount = z
  .object({ summary: z.object({ total_count: z.number() }).optional() })
  .optional();
const fbCounters = z.object({
  reactions: summaryCount,
  comments: summaryCount,
  shares: z.object({ count: z.number() }).optional(),
});
const igCounters = z.object({
  like_count: z.number().optional(),
  comments_count: z.number().optional(),
});
const insights = z.object({
  data: z.array(
    z.object({
      name: z.string(),
      values: z.array(z.object({ value: z.unknown() })).optional(),
      total_value: z.object({ value: z.unknown() }).optional(),
    }),
  ),
});

/** Metric name in Meta → our name. Each is asked on its own: one retired metric fails a batch. */
const FB_INSIGHTS: Record<string, string> = {
  post_impressions_unique: "reach",
  post_media_view: "views",
  post_clicks: "clicks",
};
const IG_INSIGHTS: Record<string, string> = {
  reach: "reach",
  views: "views",
  saved: "saved",
  shares: "shares",
};

export interface MetaOptions {
  fetch?: FetchLike;
  /** Waits between Instagram container status checks (tests pass 0). */
  pollMs?: number;
}

/**
 * Meta adapter over the Graph API. NOT_CONFIGURED without META_ACCESS_TOKEN and
 * META_PAGE_ID (Instagram also needs META_IG_USER_ID): the call throws, nothing is faked.
 * The system-user token is exchanged once for the page token, which is what posts as the page.
 */
export function createMetaPublisher(env: Env, opts: MetaOptions = {}): SocialPublisher {
  const graph = () => {
    requireIntegration(env, "facebook");
    return new GraphClient({
      token: env.META_ACCESS_TOKEN as string,
      version: env.META_GRAPH_VERSION,
      ...(opts.fetch && { fetch: opts.fetch }),
    });
  };
  const pageId = () => env.META_PAGE_ID as string;
  let cachedPageToken: Promise<string> | undefined;
  const token = (g: GraphClient) => {
    cachedPageToken ??= g
      .get(pageId(), { fields: "access_token" }, pageToken)
      .then((r) => r.access_token)
      .catch((err: unknown) => {
        cachedPageToken = undefined;
        throw err;
      });
    return cachedPageToken;
  };
  const pollMs = opts.pollMs ?? 3000;

  async function insight(
    g: GraphClient,
    t: string,
    id: string,
    names: Record<string, string>,
    extra: Record<string, string> = {},
  ): Promise<SocialMetrics> {
    const out: SocialMetrics = {};
    for (const [metric, ours] of Object.entries(names)) {
      try {
        const r = await g.get(`${id}/insights`, { metric, ...extra }, insights, t);
        const row = r.data[0];
        const value = row?.total_value?.value ?? row?.values?.at(-1)?.value;
        if (typeof value === "number") out[ours] = value;
      } catch (err) {
        if (!(err instanceof GraphError) || err.status === 0) throw err;
        // Retired or unavailable metric for this post: skip it.
      }
    }
    return out;
  }

  return {
    async publishFacebook({ image, message }) {
      const g = graph();
      const t = await token(g);
      const r = await g.post(
        `${pageId()}/photos`,
        {
          source: new Blob([new Uint8Array(image)], { type: "image/jpeg" }),
          message,
          published: "true",
        },
        photoResponse,
        t,
      );
      return { postId: r.post_id ?? `${pageId()}_${r.id}` };
    },

    async commentFacebook(postId, message) {
      const g = graph();
      const r = await g.post(`${postId}/comments`, { message }, idOnly, await token(g));
      return { commentId: r.id };
    },

    async publishInstagram({ imageUrl, caption }) {
      requireIntegration(env, "instagram");
      const g = graph();
      const t = await token(g);
      const ig = env.META_IG_USER_ID as string;
      const container = await g.post(`${ig}/media`, { image_url: imageUrl, caption }, idOnly, t);
      // Meta downloads and processes the image first; images usually take a few seconds.
      for (let i = 0; i < 20; i++) {
        const s = await g.get(container.id, { fields: "status_code" }, containerStatus, t);
        if (s.status_code === "FINISHED") break;
        if (s.status_code === "ERROR" || s.status_code === "EXPIRED") {
          throw new GraphError(`Instagram rejected the image (${s.status_code})`, 400);
        }
        if (i === 19) throw new GraphError("Instagram took too long to process the image", 504);
        if (pollMs) await new Promise((r) => setTimeout(r, pollMs));
      }
      const media = await g.post(`${ig}/media_publish`, { creation_id: container.id }, idOnly, t);
      return { mediaId: media.id };
    },

    async permalink(network, id) {
      const g = graph();
      const fields = network === "FACEBOOK" ? "permalink_url" : "permalink";
      const r = await g.get(id, { fields }, permalinkResponse, await token(g));
      return r.permalink_url ?? r.permalink ?? null;
    },

    async metrics(network, id) {
      const g = graph();
      const t = await token(g);
      if (network === "FACEBOOK") {
        const c = await g.get(
          id,
          {
            fields:
              "reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0),shares",
          },
          fbCounters,
          t,
        );
        return {
          reactions: c.reactions?.summary?.total_count ?? 0,
          comments: c.comments?.summary?.total_count ?? 0,
          shares: c.shares?.count ?? 0,
          ...(await insight(g, t, id, FB_INSIGHTS)),
        };
      }
      const c = await g.get(id, { fields: "like_count,comments_count" }, igCounters, t);
      return {
        likes: c.like_count ?? 0,
        comments: c.comments_count ?? 0,
        ...(await insight(g, t, id, IG_INSIGHTS)),
      };
    },
  };
}
