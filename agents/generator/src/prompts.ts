/**
 * The generator's prompts come from the site profile (site/src/prompts.ts): the platform
 * fixes the steps and the JSON each one returns, the site decides the words.
 */
import { site } from "@pressloom/site";
import type { Critique } from "./schemas.ts";

export type { SectionOption } from "@pressloom/config";

/** Stored in each candidate's `generation`; bumped by the site whenever a prompt changes. */
export const PROMPT_VERSION = site.prompts.version;
export const EDITORIAL_SYSTEM = site.prompts.system;
export const ideasPrompt = site.prompts.ideas;
export const scorePrompt = site.prompts.score;
export const writePrompt = site.prompts.write;
export const critiquePrompt = site.prompts.critique;
export const revisePrompt = site.prompts.revise;

export const critiqueProblems = (c: Critique): string[] => [
  ...c.issues,
  ...c.realPeople.map((p) => site.prompts.realPersonIssue(p)),
];
