import { describe, expect, it } from "vitest";
import { envSchema } from "@pressloom/config";
import { createMetaPublisher, metaConnectors } from "@pressloom/social";
import { autopostTargets } from "./social.ts";

const connectors = metaConnectors(createMetaPublisher(envSchema.parse({})));

const configured = { META_ACCESS_TOKEN: "t", META_PAGE_ID: "1", META_IG_USER_ID: "2" };
const published = (enqueuedAt = Date.now()) => ({
  topic: "article.status_changed",
  payload: { articleId: "a1", from: "APPROVED", to: "PUBLISHED" },
  enqueuedAt,
});

describe("autopostTargets", () => {
  it("does nothing while autopost is off (the default)", () => {
    expect(autopostTargets(envSchema.parse(configured), connectors, published())).toBeNull();
  });

  it("picks the configured networks named in SOCIAL_AUTOPOST", () => {
    const both = envSchema.parse({ ...configured, SOCIAL_AUTOPOST: "both" });
    expect(autopostTargets(both, connectors, published())).toEqual({
      articleId: "a1",
      networks: ["FACEBOOK", "INSTAGRAM"],
    });
    const fbOnly = envSchema.parse({ ...configured, META_IG_USER_ID: "", SOCIAL_AUTOPOST: "both" });
    expect(autopostTargets(fbOnly, connectors, published())?.networks).toEqual(["FACEBOOK"]);
  });

  it("ignores other transitions, other topics and old events", () => {
    const env = envSchema.parse({ ...configured, SOCIAL_AUTOPOST: "facebook" });
    expect(
      autopostTargets(env, connectors, {
        ...published(),
        payload: { articleId: "a1", to: "UNPUBLISHED" },
      }),
    ).toBeNull();
    expect(
      autopostTargets(env, connectors, { ...published(), topic: "article.candidate_created" }),
    ).toBeNull();
    expect(autopostTargets(env, connectors, published(Date.now() - 7 * 3600_000))).toBeNull();
  });
});

describe("SOCIAL_AUTOPOST", () => {
  it("takes a comma-separated list of network keys", () => {
    const env = envSchema.parse({ ...configured, SOCIAL_AUTOPOST: "instagram, linkedin" });
    expect(autopostTargets(env, connectors, published())?.networks).toEqual(["INSTAGRAM"]);
  });
});
