/**
 * Social connectors: one per network. The social worker only talks to this interface, so a
 * new network (LinkedIn, TikTok, YouTube, X…) is a new connector plus its enum value in the
 * schema, with no change to the posting flow (idempotency, claims, retries, metrics).
 */
import { integrationStatus, type Env, type IntegrationName } from "@pressloom/config";
import type { SocialMetrics, SocialNetworkName, SocialPublisher } from "./meta.ts";

/** What a connector receives to post one story. */
export interface StoryPost {
  /** Public URL of the story. */
  url: string;
  /** The network's text from the social kit. */
  text: string;
  /** First comment with the link, for networks that put links in comments. */
  comment: string;
  /** Public URL of the portrait kit image (networks that download it themselves). */
  imageUrl: string;
  /** The same image as bytes (networks that take an upload). */
  image: () => Promise<Buffer>;
}

export interface PostOptions {
  /** Post id saved by an earlier attempt that stopped after the post itself. */
  resume: string | null;
  /** Called as soon as the post exists, so a later failure only retries what is left. */
  saved: (externalId: string) => Promise<void>;
}

export interface SocialConnector {
  network: SocialNetworkName;
  /** Lower-case key used in SOCIAL_AUTOPOST. */
  key: string;
  label: string;
  /** Integration (in @pressloom/config) that must be CONFIGURED. */
  integration: IntegrationName;
  /** Which text of the social kit the network uses. */
  textField: "socialHook" | "instagramCaption";
  /** True when a post can exist with a follow-up step still missing (resume it). */
  resumable: boolean;
  post(story: StoryPost, opts: PostOptions): Promise<{ externalId: string; commentId?: string }>;
  permalink(externalId: string): Promise<string | null>;
  metrics(externalId: string): Promise<SocialMetrics>;
}

export type SocialConnectors = Partial<Record<SocialNetworkName, SocialConnector>>;

/** Facebook (photo post + link in the first comment) and Instagram (feed post) over Meta. */
export function metaConnectors(publisher: SocialPublisher): SocialConnectors {
  return {
    FACEBOOK: {
      network: "FACEBOOK",
      key: "facebook",
      label: "Facebook",
      integration: "facebook",
      textField: "socialHook",
      resumable: true,
      async post(story, { resume, saved }) {
        let externalId = resume;
        if (!externalId) {
          const image = await story.image();
          externalId = (await publisher.publishFacebook({ image, message: story.text })).postId;
          await saved(externalId);
        }
        const { commentId } = await publisher.commentFacebook(externalId, story.comment);
        return { externalId, commentId };
      },
      permalink: (id) => publisher.permalink("FACEBOOK", id),
      metrics: (id) => publisher.metrics("FACEBOOK", id),
    },
    INSTAGRAM: {
      network: "INSTAGRAM",
      key: "instagram",
      label: "Instagram",
      integration: "instagram",
      textField: "instagramCaption",
      resumable: false,
      async post(story) {
        const { mediaId } = await publisher.publishInstagram({
          imageUrl: story.imageUrl,
          caption: story.text,
        });
        return { externalId: mediaId };
      },
      permalink: (id) => publisher.permalink("INSTAGRAM", id),
      metrics: (id) => publisher.metrics("INSTAGRAM", id),
    },
  };
}

/** Networks on the roadmap: listed so the dashboard and docs can show them. */
export const PLANNED_NETWORKS = [
  { key: "linkedin", label: "LinkedIn", format: "link post with image" },
  { key: "x", label: "X", format: "post with image and link" },
  { key: "tiktok", label: "TikTok", format: "short video (needs video newscasts)" },
  { key: "youtube", label: "YouTube", format: "Shorts (needs video newscasts)" },
] as const;

/**
 * Networks SOCIAL_AUTOPOST names that have a connector and are configured.
 * SOCIAL_AUTOPOST is "none" or a comma-separated list of keys ("facebook,instagram");
 * "both" is kept as an alias of Facebook and Instagram.
 */
export function autopostNetworks(env: Env, connectors: SocialConnectors): SocialNetworkName[] {
  const wanted = new Set(
    env.SOCIAL_AUTOPOST.toLowerCase()
      .split(",")
      .map((s) => s.trim())
      .flatMap((s) => (s === "both" ? ["facebook", "instagram"] : [s])),
  );
  return Object.values(connectors)
    .filter((c): c is SocialConnector => Boolean(c))
    .filter(
      (c) => wanted.has(c.key) && integrationStatus(env, c.integration).status === "CONFIGURED",
    )
    .map((c) => c.network);
}
