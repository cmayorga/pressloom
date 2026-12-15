/**
 * Read-only check of the Meta setup: who the token is, which permissions it has, and which
 * pages and Instagram accounts it can reach (with the ids to put in .env). Posts nothing.
 * Usage: pnpm social:check
 */
import { z } from "zod";
import { integrationStatus, loadEnv } from "@pressloom/config";
import { GraphClient } from "./graph.ts";

const env = loadEnv();
if (!env.META_ACCESS_TOKEN) {
  console.error("Falta META_ACCESS_TOKEN en el .env.");
  process.exit(1);
}
const graph = new GraphClient({ token: env.META_ACCESS_TOKEN, version: env.META_GRAPH_VERSION });

const me = await graph.get(
  "me",
  { fields: "id,name" },
  z.object({ id: z.string(), name: z.string() }),
);
console.log(`Token de: ${me.name} (${me.id})`);

const perms = await graph.get(
  "me/permissions",
  {},
  z.object({ data: z.array(z.object({ permission: z.string(), status: z.string() })) }),
);
const granted = new Set(perms.data.filter((p) => p.status === "granted").map((p) => p.permission));
const NEEDED = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
  "instagram_manage_insights",
  "read_insights",
];
for (const p of NEEDED) console.log(`  ${granted.has(p) ? "✔" : "✘ FALTA"} ${p}`);

const pages = await graph.get(
  "me/accounts",
  { fields: "id,name,instagram_business_account{id,username}" },
  z.object({
    data: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        instagram_business_account: z.object({ id: z.string(), username: z.string() }).optional(),
      }),
    ),
  }),
);
if (pages.data.length === 0)
  console.log("\nThe token sees no page: assign the page to the system user.");
for (const p of pages.data) {
  const ig = p.instagram_business_account;
  console.log(`\nPage: ${p.name}\n  META_PAGE_ID=${p.id}`);
  console.log(
    ig
      ? `  Instagram: @${ig.username}\n  META_IG_USER_ID=${ig.id}`
      : "  No linked Instagram account",
  );
}

console.log(
  `\nFacebook: ${integrationStatus(env, "facebook").status} · Instagram: ${integrationStatus(env, "instagram").status} · Autopost: ${env.SOCIAL_AUTOPOST}`,
);
