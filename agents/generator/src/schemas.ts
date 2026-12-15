import { z } from "zod";

const unit = z.number().min(0).max(1);

export const ideaSchema = z.object({
  sectionKey: z.string().trim().min(1),
  headline: z.string().trim().min(10).max(200),
  premise: z.string().trim().min(10).max(600),
});
export type Idea = z.infer<typeof ideaSchema>;

export const ideasReplySchema = z.object({ ideas: z.array(ideaSchema).min(1).max(60) });

export const scoresReplySchema = z.object({
  scores: z
    .array(
      z.object({
        index: z.number().int().min(0),
        humor: unit,
        risk: unit,
        reason: z.string().trim().max(400).default(""),
      }),
    )
    .min(1),
});

/** A written story. Limits mirror createCandidateInput so a draft never fails its parse. */
export const draftSchema = z.object({
  headline: z.string().trim().min(10).max(200),
  dek: z.string().trim().min(10).max(400),
  body: z.string().trim().min(200).max(20_000),
  keywords: z.array(z.string().trim().min(1).max(60)).min(1).max(12),
  seoTitle: z.string().trim().max(120).optional(),
  metaDescription: z.string().trim().max(200).optional(),
  /** English prompt for the hero image. */
  imagePrompt: z.string().trim().min(10).max(1500),
  /** Alt text for the hero image, in the site's language; optional so a draft is never lost over it. */
  imageAlt: z.string().trim().min(3).max(300).optional(),
});
export type Draft = z.infer<typeof draftSchema>;

export const critiqueSchema = z.object({
  humor: unit,
  risk: unit,
  realPeople: z.array(z.string().trim().min(1)).default([]),
  issues: z.array(z.string().trim().min(1)).default([]),
  verdict: z.enum(["ok", "revise", "discard"]),
});
export type Critique = z.infer<typeof critiqueSchema>;
