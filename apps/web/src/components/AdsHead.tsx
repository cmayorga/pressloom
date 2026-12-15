import type { AdsenseConfig } from "@/lib/ads";

/**
 * Head tags for AdSense. Consent Mode v2 starts with everything denied; Google's
 * certified CMP (configured in AdSense → Privacy & messaging) shows the EU banner and
 * updates the consent. Nothing is loaded when ads are not on AdSense.
 */
export function AdsHead({ adsense }: { adsense: AdsenseConfig | null }) {
  if (!adsense) return null;
  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html:
            "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}" +
            "gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',wait_for_update:500});",
        }}
      />
      <script
        async
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${adsense.client}`}
        crossOrigin="anonymous"
      />
    </>
  );
}
