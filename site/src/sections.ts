import type { SectionSeed } from "@pressloom/config";

/** Menu and submenus. Keys are stable; names and slugs are per language. */
export const sections: readonly SectionSeed[] = [
  {
    key: "news",
    names: {
      en: { name: "News", slug: "news", description: "What happened while nobody was looking." },
    },
    children: [
      { key: "crime", names: { en: { name: "Crime", slug: "crime" } } },
      { key: "courts", names: { en: { name: "Courts", slug: "courts" } } },
      { key: "city-hall", names: { en: { name: "City Hall", slug: "city-hall" } } },
    ],
  },
  {
    key: "work",
    names: { en: { name: "Work", slug: "work" } },
    children: [
      { key: "office-life", names: { en: { name: "Office Life", slug: "office-life" } } },
      { key: "startups", names: { en: { name: "Startups", slug: "startups" } } },
    ],
  },
  {
    key: "tech",
    names: { en: { name: "Tech", slug: "tech" } },
    children: [
      { key: "gadgets", names: { en: { name: "Gadgets", slug: "gadgets" } } },
      { key: "ai", names: { en: { name: "Artificial Intelligence", slug: "ai" } } },
    ],
  },
  {
    key: "life",
    names: { en: { name: "Life", slug: "life" } },
    children: [
      { key: "neighbours", names: { en: { name: "Neighbours", slug: "neighbours" } } },
      { key: "dating", names: { en: { name: "Dating", slug: "dating" } } },
      { key: "travel", names: { en: { name: "Travel", slug: "travel" } } },
      { key: "pets", names: { en: { name: "Pets", slug: "pets" } } },
    ],
  },
  { key: "sport", names: { en: { name: "Sport", slug: "sport" } } },
  { key: "science", names: { en: { name: "Science", slug: "science" } } },
];
