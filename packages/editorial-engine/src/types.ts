/**
 * Plain snapshots the gates evaluate. They mirror the database enums as string unions so
 * the gates stay pure (no Prisma import) and are trivially testable.
 */
import type { Language } from "@pressloom/config";

export type { Language };

export type ArticleStatus =
  "CANDIDATE" | "APPROVED" | "SCHEDULED" | "PUBLISHED" | "REJECTED" | "UNPUBLISHED";

export type BlockedKind = "PERSON" | "TERM";

export interface TranslationSnapshot {
  language: Language;
  headline: string;
  slug: string;
  dek: string | null;
  body: string;
}

export interface ArticleSnapshot {
  id: string;
  status: ArticleStatus;
  sectionActive: boolean;
  translations: TranslationSnapshot[];
  /** A HERO image with stored media and alt text in every translation's language. */
  heroLanguages: Language[];
  scheduledAt: Date | null;
}

export interface BlockedSnapshot {
  kind: BlockedKind;
  /** Normalized (see normalizeName). */
  value: string;
}

export interface GateResult {
  gate: string;
  passed: boolean;
  reasons: string[];
}
