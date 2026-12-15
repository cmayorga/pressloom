/**
 * The active site profile. This folder is the only place a newspaper built on Pressloom
 * needs to change: brand, languages, sections, editorial voice, image style and legal texts
 * (legal/). This one is an example: an invented satirical newspaper in English.
 */
import { defineSite, sectionKeysOf } from "@pressloom/config";
import { demo } from "./demo.ts";
import { prompts } from "./prompts.ts";
import { sections } from "./sections.ts";

export const site = defineSite({
  id: "inkwell",
  name: "The Inkwell Courier",
  wordmark: [{ text: "INKWELL" }, { text: " COURIER", accent: true }],
  mode: "satire",
  languages: { default: "en", active: ["en"] },
  adminLanguage: "en",
  intlLocale: { en: "en-GB" },
  timeZone: "Europe/London",
  firstIssue: "2026-12-01",
  theme: { ink: "#14161a", paper: "#ffffff", spot: "#0b5cad", accent: "#e4572e" },
  copy: {
    en: {
      tagline: "Unbelievable news, invented daily",
      homeTitle: "The Inkwell Courier · Unbelievable news, invented daily",
      homeDescription:
        "A satirical newspaper of invented stories: absurd crimes, office sagas, rogue gadgets and dubious science.",
      byline: "Inkwell Courier newsroom",
      disclaimer:
        "The Inkwell Courier is a satirical newspaper: every story, person, place and quote is invented. Any resemblance to reality is pure coincidence.",
      overrides: { price: "Price: one laugh" },
      aiImageLabel: "AI-GENERATED IMAGE",
      imageAltPrefix: "Satirical illustration",
      shareCardLabel: "The Inkwell Courier",
      kitFooter: "FULL STORY AT THE INKWELL COURIER",
    },
  },
  sections,
  legalSlugs: { en: { notice: "legal-notice", privacy: "privacy", cookies: "cookies" } },
  prompts,
  demo,
  social: {
    linkComment: (url) => `The full story is here 👉 ${url}`,
    instagramBioLine: "🔗 The full story: link in bio.",
    instagramDropLine: /comment/i,
  },
  images: {
    style:
      "Tabloid press photograph of a present-day scene (modern clothes, phones, cars and " +
      "interiors of today), harsh direct on-camera flash, heavy film grain, black and white, " +
      "slightly overexposed, documentary framing, wide horizontal composition. Invented " +
      "anonymous people only. No text, no captions, no logos.",
    description: "Satirical, invented story. AI-generated image; no real people or events.",
  },
});

export type Site = typeof site;
/** Languages the site publishes in. */
export const SITE_LANGUAGES = site.languages.active;
export const DEFAULT_LANGUAGE = site.languages.default;
/** Every section key, parents first. */
export const SECTION_KEYS: readonly string[] = sectionKeysOf(site.sections);
export const SECTION_TREE = site.sections;
