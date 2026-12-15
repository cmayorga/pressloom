import type { EditorialConfig, Language } from "./editorial.ts";

/**
 * A site profile: everything that makes one newspaper different from another built on the
 * same platform. The platform reads the active profile from the `@pressloom/site` package
 * (the `site/` folder at the repo root); a new newspaper is a clone with its own `site/`.
 */

/** One node of the section menu. Keys are stable; names and slugs are per language. */
export interface SectionSeed {
  key: string;
  names: Partial<Record<Language, { name: string; slug: string; description?: string }>>;
  children?: SectionSeed[];
}

/** The section a story is filed under, as the prompts see it. */
export interface SectionOption {
  key: string;
  name: string;
  parent?: string;
}

export interface IdeaInput {
  sectionKey: string;
  headline: string;
  premise: string;
}

export interface DraftInput {
  headline: string;
  dek: string;
  body: string;
}

export interface StoryInput {
  headline: string;
  dek?: string | null;
  body: string;
  /** Free-text instruction typed by the editor in the dashboard. */
  hint?: string;
}

/**
 * The newsroom's voice. Every prompt returns plain text; the JSON shape each one asks for
 * is fixed by the platform (see the generator's schemas), so a profile only changes words.
 */
export interface SitePrompts {
  /** Bumped whenever a prompt changes; stored with each candidate. */
  version: string;
  /** System prompt shared by every step: the editorial line and the red lines. */
  system: string;
  ideas(input: {
    count: number;
    sections: SectionOption[];
    recentHeadlines: string[];
    rejections: { headline: string; reason: string }[];
  }): string;
  score(ideas: IdeaInput[], cfg: EditorialConfig["generation"]): string;
  write(
    idea: IdeaInput,
    section: SectionOption | undefined,
    cfg: EditorialConfig["content"],
  ): string;
  critique(draft: DraftInput): string;
  revise(draft: DraftInput, problems: string[], cfg: EditorialConfig["content"]): string;
  /** Issue added when the critic finds a name that looks like a real person. */
  realPersonIssue(name: string): string;
  headlines(story: StoryInput, count: number, maxChars: number): string;
  social(story: StoryInput): string;
}

export interface SiteSocialCopy {
  /** First comment under a Facebook post, carrying the link. */
  linkComment(url: string): string;
  /** Line appended to Instagram captions (links are not clickable there). */
  instagramBioLine: string;
  /** Lines of a model's Instagram draft that point to comments; they are dropped. */
  instagramDropLine: RegExp;
}

/** Reader-facing strings of the public site that carry the brand's voice. */
export interface SiteCopy {
  tagline: string;
  homeTitle: string;
  homeDescription: string;
  byline: string;
  /** The content-mode disclaimer shown once in the footer of every page. */
  disclaimer: string;
  /** Optional overrides of the platform's generic strings (see the web dictionary). */
  overrides?: Record<string, string>;
  /** Label burnt into AI-generated photos (EU AI Act, art. 50). */
  aiImageLabel: string;
  /** Fallback alt text of a generated image: "<prefix>: <headline>". */
  imageAltPrefix: string;
  /** Label of the typographic share card when a story has no photo. */
  shareCardLabel: string;
  /** Instagram/share kit footer line, e.g. "Full story at example.com". */
  kitFooter: string;
}

/** What a legal text can show; the web app fills it in from LEGAL_* in .env. */
export interface LegalRenderProps<Node = unknown> {
  siteName: string;
  /** Cookie prefix of the dashboard session (the site id). */
  siteId: string;
  /** Public host, e.g. news.example.com. */
  host: string;
  info: {
    name?: string | undefined;
    id?: string | undefined;
    address?: string | undefined;
    email?: string | undefined;
    registry?: string | undefined;
  };
  /** Localized paths of the three legal pages. */
  paths: { notice: string; privacy: string; cookies: string };
  /** Renders a required owner detail, or a visible "pending" mark while it is not set. */
  field(value: string | undefined, label: string): Node;
}

export interface LegalDoc<Node = unknown> {
  title: string;
  /** Date shown as "last updated", already written in the page's language. */
  updated: string;
  /** Returns the body (React nodes in the web app; config itself stays React-free). */
  render(props: LegalRenderProps<Node>): Node;
}

/**
 * Legal texts of one language, exported from `@pressloom/site/legal` (only the web app loads
 * them). They depend on the owner's jurisdiction: have them reviewed.
 */
export interface SiteLegal<Node = unknown> {
  /** Names of the required LEGAL_* details, listed while any is missing. */
  requiredLabels: { name: string; id: string; address: string; email: string };
  updatedLabel: string;
  pendingLabel: string;
  notice: LegalDoc<Node>;
  privacy: LegalDoc<Node>;
  cookies: LegalDoc<Node>;
}

/** A published story for local development (`pnpm db:seed:demo`), never in production. */
export interface DemoStory {
  sectionKey: string;
  headline: string;
  dek: string;
  paragraphs: string[];
}

export interface LegalSlugs {
  notice: string;
  privacy: string;
  cookies: string;
}

export interface SiteProfile {
  /** Lowercase identifier: cookie prefix, file names. */
  id: string;
  /** Brand as written in titles and metadata. */
  name: string;
  /** The wordmark as drawn in the masthead and on images; `accent` parts use the accent colour. */
  wordmark: { text: string; accent?: boolean }[];
  /** Optional mark drawn next to the wordmark (a file under apps/web/public). */
  logo?: { src: string; width: number; height: number };
  /**
   * What the site publishes. `satire`: invented stories, invented people, a disclaimer in
   * the footer. Other modes (real news with sources) are on the roadmap.
   */
  mode: "satire";
  languages: { default: Language; active: readonly Language[] };
  /** Language of the dashboard (newsroom), independent of the site's languages. */
  adminLanguage: Language;
  /** BCP 47 tag per language for dates (Intl). */
  intlLocale: Partial<Record<Language, string>>;
  timeZone: string;
  /** First issue: the masthead counts years and issues from here (UTC date). */
  firstIssue: string;
  theme: {
    ink: string;
    paper: string;
    /** Spot colour for links and rules; must pass AA on paper. */
    spot: string;
    /** Brand accent (wordmark parts, image bands). */
    accent: string;
  };
  copy: Partial<Record<Language, SiteCopy>>;
  sections: readonly SectionSeed[];
  /**
   * URL segment of each legal page per language, e.g. { privacy: "privacidad" }. The texts
   * themselves are in `@pressloom/site/legal`.
   */
  legalSlugs: Partial<Record<Language, LegalSlugs>>;
  prompts: SitePrompts;
  social: SiteSocialCopy;
  /** Demo stories in the default language, for local development. */
  demo: readonly DemoStory[];
  images: {
    /** House style appended to every scene description sent to the image model. */
    style: string;
    /** EXIF ImageDescription of generated images. */
    description: string;
  };
}

const flatten = (nodes: readonly SectionSeed[]): SectionSeed[] =>
  nodes.flatMap((n) => [n, ...flatten(n.children ?? [])]);

/** Checks a profile once at load time; a broken profile must never reach production. */
export function defineSite(profile: SiteProfile): SiteProfile {
  const { languages, copy, sections } = profile;
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(profile.id)) {
    throw new Error(`site.id "${profile.id}" must be lowercase letters, digits or dashes`);
  }
  if (!languages.active.includes(languages.default)) {
    throw new Error("site.languages.default must be one of site.languages.active");
  }
  const all = flatten(sections);
  const keys = all.map((s) => s.key);
  if (new Set(keys).size !== keys.length) throw new Error("site.sections has duplicate keys");
  for (const lang of languages.active) {
    if (!copy[lang]) throw new Error(`site.copy is missing the "${lang}" strings`);
    if (!profile.intlLocale[lang]) throw new Error(`site.intlLocale is missing "${lang}"`);
    if (!profile.legalSlugs[lang]) throw new Error(`site.legalSlugs is missing "${lang}"`);
    const slugs = all.map((s) => s.names[lang]?.slug);
    if (slugs.some((s) => !s)) throw new Error(`a section has no "${lang}" name/slug`);
    if (new Set(slugs).size !== slugs.length) throw new Error(`duplicate "${lang}" section slug`);
  }
  if (Number.isNaN(Date.parse(profile.firstIssue)))
    throw new Error("site.firstIssue is not a date");
  return profile;
}

/** Keys of the sections a story can be filed under (subsections, or parents without any). */
export const leafKeysOf = (sections: readonly SectionSeed[]): string[] =>
  flatten(sections)
    .filter((s) => !s.children?.length)
    .map((s) => s.key);

/** Every section key, parents first. */
export const sectionKeysOf = (sections: readonly SectionSeed[]): string[] =>
  flatten(sections).map((s) => s.key);
