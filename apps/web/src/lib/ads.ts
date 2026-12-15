/**
 * Ad slots, independent of the ad network: pages ask where slots go; the network
 * only fills them. No pop-unders, no interstitials, no paginated stories.
 */
export type AdMode = "off" | "placeholder" | "adsense";

/** AdSense settings when ADS_MODE=adsense: the publisher and one ad unit id per slot. */
export interface AdsenseConfig {
  client: string;
  slots: Partial<Record<AdSlotName, string | undefined>>;
}

export type AdSlotName =
  /** In the story body: after paragraph 2, then every N paragraphs. */
  | "in-article"
  /** Desktop sidebar, sticky. */
  | "sidebar"
  /** Mobile only: fixed banner at the bottom of the screen. */
  | "anchor"
  /** Recommended-content widget at the end of the story (Taboola/Outbrain/MGID style). */
  | "recommended"
  /** Between blocks on the front page and section lists. */
  | "feed";

/**
 * Paragraph indexes (0-based) after which an in-article slot goes: after the 2nd and then
 * every `every` paragraphs, never after the last one (the story ends with text, not an ad).
 */
export function inArticleSlots(paragraphs: number, every: number): number[] {
  const step = Math.max(2, Math.floor(every));
  const out: number[] = [];
  for (let i = 1; i < paragraphs - 1; i += step) out.push(i);
  return out;
}
