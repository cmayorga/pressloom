import type { AdMode, AdsenseConfig, AdSlotName } from "@/lib/ads";

/** AdSense formats per slot: responsive display, and "autorelaxed" (multiplex) for recommended. */
const ADSENSE_FORMAT: Record<AdSlotName, string> = {
  "in-article": "fluid",
  sidebar: "auto",
  feed: "auto",
  anchor: "horizontal",
  recommended: "autorelaxed",
};

/**
 * One ad slot. "off" renders nothing; "placeholder" draws a labelled box of the size the
 * network will use; "adsense" puts an AdSense unit in that same box. The box keeps its
 * height, so nothing jumps when the ad loads (CLS). A slot without a unit id stays empty.
 */
export function AdSlot({
  name,
  mode,
  adsense = null,
}: {
  name: AdSlotName;
  mode: AdMode;
  adsense?: AdsenseConfig | null;
}) {
  if (mode === "off") return null;
  const unit = mode === "adsense" ? adsense?.slots[name] : undefined;
  if (mode === "adsense" && (!adsense || !unit)) return null;
  return (
    <aside className={`ad ad--${name}`} data-ad-slot={name} aria-label="Publicidad">
      <span className="ad__label">Publicidad</span>
      {adsense && unit ? (
        <>
          <ins
            className="adsbygoogle"
            style={{ display: "block", width: "100%" }}
            data-ad-client={adsense.client}
            data-ad-slot={unit}
            data-ad-format={ADSENSE_FORMAT[name]}
            {...(name === "in-article" && { "data-ad-layout": "in-article" })}
            {...(name !== "recommended" &&
              name !== "in-article" && { "data-full-width-responsive": "true" })}
          />
          <script
            dangerouslySetInnerHTML={{
              __html: "(window.adsbygoogle=window.adsbygoogle||[]).push({});",
            }}
          />
        </>
      ) : null}
    </aside>
  );
}
