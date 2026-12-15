"use client";

type Googlefc = { callbackQueue: unknown[]; showRevocationMessage: () => void };

/**
 * Reopens the consent choices. The banner itself is Google's certified CMP (AdSense
 * "Privacy & messaging"), loaded with the AdSense tag; this only asks it to show again.
 */
export function CookieSettings({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="footer__cookies"
      onClick={() => {
        const w = window as unknown as { googlefc?: Googlefc };
        w.googlefc ??= { callbackQueue: [] } as unknown as Googlefc;
        w.googlefc.callbackQueue ??= [];
        w.googlefc.callbackQueue.push(() => w.googlefc?.showRevocationMessage());
      }}
    >
      {label}
    </button>
  );
}
