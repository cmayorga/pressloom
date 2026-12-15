/**
 * Legal pages of the site, one entry per active language. A separate entry point so that
 * only the web app (which renders React) loads them.
 */
import type { ReactNode } from "react";
import type { Language, SiteLegal } from "@pressloom/config";
import { legalEn } from "./en.tsx";

export const legal: Partial<Record<Language, SiteLegal<ReactNode>>> = { en: legalEn };
