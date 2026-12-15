import { z } from "zod";

/**
 * Languages the platform supports (one value of the database's Language enum each, and one
 * web dictionary each). A site publishes in the subset its profile declares as active.
 */
export const LANGUAGES = ["es", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

const unit = z.number().min(0).max(1);

/**
 * Editorial configuration stored versioned in `editorial_configurations`. It drives the
 * deterministic gates and the daily generator; no model can modify it.
 */
export const editorialConfigSchema = z
  .object({
    languages: z.object({
      active: z.array(z.enum(LANGUAGES)).min(1),
    }),
    generation: z.object({
      /** Candidates shown in the dashboard tray every day. */
      candidatesPerDay: z.number().int().min(1).max(12),
      /** Ideas brainstormed per run before scoring and keeping the best ones. */
      ideasPerRun: z.number().int().min(1).max(50),
      /** Ideas the generator rates above this risk never reach the tray. */
      maxRiskScore: unit,
      /** Ideas the generator rates below this humour score never reach the tray. */
      minHumorScore: unit,
    }),
    content: z.object({
      maxHeadlineChars: z.number().int().min(40).max(200),
      minBodyChars: z.number().int().min(100),
      maxBodyChars: z.number().int().min(500),
      /** The entradilla is what Facebook shows below the headline. */
      requireDek: z.boolean(),
      bannedExpressions: z.array(z.string()),
    }),
    images: z.object({
      /** REQUIRED: a story cannot be approved or published without a hero image. */
      policy: z.enum(["REQUIRED", "OPTIONAL"]),
    }),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.content.maxBodyChars <= cfg.content.minBodyChars) {
      ctx.addIssue({
        code: "custom",
        path: ["content", "maxBodyChars"],
        message: "maxBodyChars must be greater than minBodyChars",
      });
    }
    if (cfg.generation.ideasPerRun < cfg.generation.candidatesPerDay) {
      ctx.addIssue({
        code: "custom",
        path: ["generation", "ideasPerRun"],
        message: "ideasPerRun cannot be lower than candidatesPerDay",
      });
    }
  });

export type EditorialConfig = z.infer<typeof editorialConfigSchema>;

/** Version 1, seeded on first install. Images stay OPTIONAL until image generation lands. */
export const defaultEditorialConfig: EditorialConfig = {
  languages: { active: ["es"] },
  generation: { candidatesPerDay: 4, ideasPerRun: 15, maxRiskScore: 0.4, minHumorScore: 0.6 },
  content: {
    maxHeadlineChars: 140,
    minBodyChars: 600,
    maxBodyChars: 6000,
    requireDek: true,
    bannedExpressions: [],
  },
  images: { policy: "OPTIONAL" },
};
