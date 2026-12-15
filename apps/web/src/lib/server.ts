import "server-only";
import { cache } from "react";
import { loadEnv } from "@pressloom/config";
import { ContentRepository } from "@pressloom/content";
import { getPrisma } from "@pressloom/database";
import type { AdMode, AdsenseConfig } from "./ads";

/** Single server-side entry point to content. Never imported by client components. */
export const getEnv = cache(() => loadEnv());

export const getContent = cache(() => {
  const env = getEnv();
  return new ContentRepository(getPrisma(env), { assetsBaseUrl: mediaBaseUrl() });
});

/** Local media storage is served by the /media route; otherwise R2. */
export const isLocalMedia = (): boolean => getEnv().MEDIA_STORAGE === "local";

export const mediaBaseUrl = (): string | undefined =>
  isLocalMedia() ? "/media" : getEnv().R2_PUBLIC_BASE_URL;

export const baseUrl = (): string => getEnv().APP_BASE_URL.replace(/\/$/, "");

/** Only production is indexable: staging and local must never compete with news.example.com. */
export const isIndexable = (): boolean => getEnv().APP_ENV === "production";

/**
 * Ad slots: mode, in-article frequency and, for AdSense, the publisher and unit ids
 * (see lib/ads.ts). AdSense without a publisher id falls back to "off".
 */
export const adsConfig = (): { mode: AdMode; every: number; adsense: AdsenseConfig | null } => {
  const env = getEnv();
  const adsense =
    env.ADS_MODE === "adsense" && env.ADSENSE_CLIENT
      ? {
          client: env.ADSENSE_CLIENT,
          slots: {
            "in-article": env.ADSENSE_SLOT_IN_ARTICLE,
            sidebar: env.ADSENSE_SLOT_SIDEBAR,
            feed: env.ADSENSE_SLOT_FEED,
            anchor: env.ADSENSE_SLOT_ANCHOR,
            recommended: env.ADSENSE_SLOT_RECOMMENDED,
          },
        }
      : null;
  const mode: AdMode = env.ADS_MODE === "adsense" && !adsense ? "off" : env.ADS_MODE;
  return { mode, every: env.ADS_IN_ARTICLE_EVERY, adsense };
};
