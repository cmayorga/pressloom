import { defaultEditorialConfig, type EditorialConfig } from "@pressloom/config";
import type { ArticleSnapshot } from "./types.ts";

export const longBody = (sentence = "A man reports that his hen trades on the stock market. ") =>
  sentence.repeat(Math.ceil(700 / sentence.length));

export const article = (over: Partial<ArticleSnapshot> = {}): ArticleSnapshot => ({
  id: "a1",
  status: "CANDIDATE",
  sectionActive: true,
  translations: [
    {
      language: "es",
      headline: "Detenido un hombre por robar 300 metros de cola",
      slug: "detenido-un-hombre-por-robar-300-metros-de-cola",
      dek: "Se ponía el último y se iba.",
      body: longBody(),
    },
  ],
  heroLanguages: [],
  scheduledAt: null,
  ...over,
});

export const config = (mutate: (c: EditorialConfig) => void = () => {}): EditorialConfig => {
  const c = structuredClone(defaultEditorialConfig);
  mutate(c);
  return c;
};
