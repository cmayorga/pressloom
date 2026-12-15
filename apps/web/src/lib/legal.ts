import "server-only";
import type { ReactNode } from "react";
import type { LegalSlugs, SiteLegal } from "@pressloom/config";
import type { Locale } from "@pressloom/content";
import { site } from "@pressloom/site";
import { legal } from "@pressloom/site/legal";
import { getEnv } from "./server";

export type LegalDocKey = keyof LegalSlugs;

export interface LegalInfo {
  name: string | undefined;
  id: string | undefined;
  address: string | undefined;
  email: string | undefined;
  registry: string | undefined;
  /** Required fields still missing (shown on the pages until they are filled). */
  missing: string[];
}

/** The site's legal texts in one language (site/src/legal). */
export function legalTexts(lang: Locale): SiteLegal<ReactNode> {
  const texts = legal[lang];
  if (!texts) throw new Error(`site/src/legal has no "${lang}" texts`);
  return texts;
}

/** Site owner details for the legal pages (LEGAL_* in .env). */
export function legalInfo(lang: Locale): LegalInfo {
  const env = getEnv();
  const info = {
    name: env.LEGAL_OWNER_NAME,
    id: env.LEGAL_OWNER_ID,
    address: env.LEGAL_ADDRESS,
    email: env.LEGAL_CONTACT_EMAIL,
    registry: env.LEGAL_REGISTRY,
  };
  const labels = legalTexts(lang).requiredLabels;
  const required = ["name", "id", "address", "email"] as const;
  return { ...info, missing: required.filter((k) => !info[k]).map((k) => labels[k]) };
}

/** Public path of a legal page, with the segment of that language (/es/privacidad). */
export function legalPath(lang: Locale, doc: LegalDocKey): string {
  return `/${lang}/${site.legalSlugs[lang]?.[doc] ?? doc}`;
}
