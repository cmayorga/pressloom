import { site } from "@pressloom/site";

/** The site's wordmark in the dashboard: accent parts in bold brand colour. */
export function AdminBrand() {
  return <>{site.wordmark.map((p, i) => (p.accent ? <b key={i}>{p.text}</b> : p.text))}</>;
}
