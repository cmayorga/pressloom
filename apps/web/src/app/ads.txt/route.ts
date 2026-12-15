import { getEnv } from "@/lib/server";

export const dynamic = "force-dynamic";

/**
 * ads.txt (IAB): which networks may sell this site's ad space. Built from ADSENSE_CLIENT
 * (Google's certification id f08c47fec0942fa0) plus ADS_TXT_EXTRA lines. 404 while no
 * network is configured, so crawlers do not cache an empty file.
 */
export function GET() {
  const env = getEnv();
  const lines: string[] = [];
  if (env.ADSENSE_CLIENT) {
    lines.push(`google.com, ${env.ADSENSE_CLIENT.replace(/^ca-/, "")}, DIRECT, f08c47fec0942fa0`);
  }
  for (const extra of env.ADS_TXT_EXTRA?.split("|") ?? []) {
    if (extra.trim()) lines.push(extra.trim());
  }
  if (lines.length === 0) return new Response("Not found", { status: 404 });
  return new Response(`${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
