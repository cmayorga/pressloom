import type { EditorialConfig } from "@pressloom/config";
import { isValidSlug, normalizeName } from "./normalize.ts";
import type { ArticleSnapshot, BlockedSnapshot, GateResult, TranslationSnapshot } from "./types.ts";

const result = (gate: string, reasons: string[]): GateResult => ({
  gate,
  passed: reasons.length === 0,
  reasons,
});

const fullText = (t: TranslationSnapshot): string => [t.headline, t.dek ?? "", t.body].join("\n");

const BLOCKED_KIND = { PERSON: "a blocked person", TERM: "a blocked term" } as const;

/** Whole-phrase match on normalized text, so "ana" never matches "banana". */
export function containsPhrase(text: string, phrase: string): boolean {
  const hay = ` ${normalizeName(text)} `;
  const needle = normalizeName(phrase);
  return needle.length > 0 && hay.includes(` ${needle} `);
}

/** Length and shape of every translation. */
export function contentGate(article: ArticleSnapshot, cfg: EditorialConfig): GateResult {
  const reasons: string[] = [];
  const c = cfg.content;
  if (article.translations.length === 0) reasons.push("the story has no text");
  for (const t of article.translations) {
    const label = `[${t.language}]`;
    const headline = t.headline.trim();
    if (!headline) reasons.push(`${label} the headline is empty`);
    if (headline.length > c.maxHeadlineChars) {
      reasons.push(
        `${label} the headline has ${headline.length} characters (maximum ${c.maxHeadlineChars})`,
      );
    }
    if (c.requireDek && !t.dek?.trim()) reasons.push(`${label} the dek is missing`);
    const body = t.body.trim().length;
    if (body < c.minBodyChars)
      reasons.push(`${label} the body has ${body} characters (minimum ${c.minBodyChars})`);
    if (body > c.maxBodyChars)
      reasons.push(`${label} the body has ${body} characters (maximum ${c.maxBodyChars})`);
    if (!isValidSlug(t.slug)) reasons.push(`${label} the URL slug "${t.slug}" is not valid`);
  }
  return result("content", reasons);
}

/** Every active language has a translation. */
export function languageGate(article: ArticleSnapshot, cfg: EditorialConfig): GateResult {
  const have = new Set(article.translations.map((t) => t.language));
  const missing = cfg.languages.active.filter((l) => !have.has(l));
  return result(
    "language",
    missing.map((l) => `the ${l} text is missing`),
  );
}

/** Expressions the editors banned from every story. */
export function toneGate(article: ArticleSnapshot, cfg: EditorialConfig): GateResult {
  const reasons: string[] = [];
  for (const t of article.translations) {
    for (const e of cfg.content.bannedExpressions) {
      if (containsPhrase(fullText(t), e)) reasons.push(`[${t.language}] banned expression "${e}"`);
    }
  }
  return result("tone", reasons);
}

/**
 * Real people and terms that must never appear. Everyone in a satirical story is invented;
 * the blocklist catches the names a model might still borrow from the real world.
 */
export function blocklistGate(article: ArticleSnapshot, blocked: BlockedSnapshot[]): GateResult {
  const reasons: string[] = [];
  for (const t of article.translations) {
    const text = fullText(t);
    for (const b of blocked) {
      if (containsPhrase(text, b.value)) {
        reasons.push(`[${t.language}] mentions ${BLOCKED_KIND[b.kind]} "${b.value}"`);
      }
    }
  }
  return result("blocklist", reasons);
}

/** With images REQUIRED, every translation needs a hero image with alt text in its language. */
export function imageGate(article: ArticleSnapshot, cfg: EditorialConfig): GateResult {
  if (cfg.images.policy === "OPTIONAL") return result("image", []);
  const have = new Set(article.heroLanguages);
  return result(
    "image",
    article.translations
      .filter((t) => !have.has(t.language))
      .map((t) => `[${t.language}] the hero image with alt text is missing`),
  );
}

export function sectionGate(article: ArticleSnapshot): GateResult {
  return result("section", article.sectionActive ? [] : ["the section is inactive or deleted"]);
}

/** A scheduled story needs a publication time in the future. */
export function scheduleGate(article: ArticleSnapshot, now: Date): GateResult {
  if (!article.scheduledAt) return result("schedule", ["the publication time is missing"]);
  return result(
    "schedule",
    article.scheduledAt > now ? [] : ["the publication time is in the past"],
  );
}

/** What a new candidate must pass before it reaches the tray. */
export function candidateGates(
  article: ArticleSnapshot,
  cfg: EditorialConfig,
  blocked: BlockedSnapshot[],
): GateResult[] {
  return [contentGate(article, cfg), toneGate(article, cfg), blocklistGate(article, blocked)];
}

/** What a story must pass to be approved, scheduled or published (the publisher re-checks). */
export function publishableGates(
  article: ArticleSnapshot,
  cfg: EditorialConfig,
  blocked: BlockedSnapshot[],
): GateResult[] {
  return [
    sectionGate(article),
    languageGate(article, cfg),
    ...candidateGates(article, cfg, blocked),
    imageGate(article, cfg),
  ];
}
