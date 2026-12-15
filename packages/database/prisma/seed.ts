/**
 * Idempotent seed: the section tree (menu and submenus) and editorial
 * configuration v1. Safe to run repeatedly; never overwrites data edited by an admin.
 */
import { join } from "node:path";
import { config as loadDotenv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { defaultEditorialConfig, editorialConfigSchema, type SectionSeed } from "@pressloom/config";
import { site } from "@pressloom/site";
import { PrismaClient } from "../src/generated/prisma/client.ts";

loadDotenv({ path: join(import.meta.dirname, "..", "..", "..", ".env"), quiet: true });
const url =
  process.env.PRISMA_TARGET === "test" ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL / TEST_DATABASE_URL not set");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function seedSection(node: SectionSeed, position: number, parentId: string | null) {
  const section = await prisma.section.upsert({
    where: { key: node.key },
    create: { key: node.key, position, parentId },
    update: {},
  });
  for (const language of site.languages.active) {
    const t = node.names[language];
    if (!t) continue;
    await prisma.sectionTranslation.upsert({
      where: { sectionId_language: { sectionId: section.id, language } },
      create: {
        sectionId: section.id,
        language,
        name: t.name,
        slug: t.slug,
        description: t.description ?? null,
      },
      update: {},
    });
  }
  for (const [i, child] of (node.children ?? []).entries()) {
    await seedSection(child, i, section.id);
  }
}

async function seedEditorialConfig(): Promise<void> {
  if ((await prisma.editorialConfiguration.count()) > 0) return;
  await prisma.editorialConfiguration.create({
    data: {
      version: 1,
      config: editorialConfigSchema.parse({
        ...defaultEditorialConfig,
        languages: { active: [...site.languages.active] },
      }),
      active: true,
      createdBy: "system:seed",
      comment: "Initial configuration (platform defaults)",
    },
  });
}

for (const [i, node] of site.sections.entries()) await seedSection(node, i, null);
await seedEditorialConfig();
console.log(`seed: ${site.sections.length} top-level sections, editorial config ready`);
await prisma.$disconnect();
