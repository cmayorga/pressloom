import type { MetadataRoute } from "next";
import { baseUrl, isIndexable } from "@/lib/server";

export const dynamic = "force-dynamic";

/** Only production is crawlable; staging and local disallow everything. */
export default function robots(): MetadataRoute.Robots {
  if (!isIndexable()) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/admin"] },
    sitemap: `${baseUrl()}/sitemap.xml`,
    host: baseUrl(),
  };
}
