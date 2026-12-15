"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  changeSection,
  editTranslation,
  EditorialError,
  transitionArticle,
  type Actor,
  type ArticleStatus,
  type TransitionOutcome,
} from "@pressloom/editorial-engine";
import { DEFAULT_LANGUAGE } from "@pressloom/site";
import type { ModelUsageStore } from "@pressloom/model-router";
import { getEnv } from "@/lib/server";
import { getAuth, getJobs, getPrismaClient, requireEditor } from "@/lib/admin/server";
import { zonedLocalToDate } from "@/lib/admin/time";
import { ui } from "@/lib/admin/i18n";
import type { SocialNetworkName } from "@pressloom/social";

/**
 * Dashboard actions. Every one re-checks the session (a server action is a public POST
 * endpoint), validates its input with Zod and goes through the editorial engine: the same
 * state machine and gates as everything else. Results come back as ?ok= / ?error= notices.
 */

const id = z.uuid();
const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

const editorActor = (editorId: string): Actor => ({ type: "user", id: editorId });

function back(path: string, kind: "ok" | "error", message: string): never {
  const url = new URL(path, "http://x");
  url.searchParams.set(kind, message.slice(0, 300));
  redirect(`${url.pathname}${url.search}${url.hash}`);
}

function returnPath(form: FormData, fallback: string): string {
  const p = str(form.get("returnTo"));
  return p.startsWith("/admin") && !p.startsWith("//") ? p : fallback;
}

function gateMessage(outcome: TransitionOutcome): string {
  if (outcome.rejection === "INVALID_TRANSITION") return ui.notices.invalidTransition;
  if (outcome.rejection === "ACTOR_NOT_ALLOWED") return ui.notices.notAllowed;
  const reasons = outcome.gates.flatMap((g) => (g.passed ? [] : g.reasons));
  return ui.notices.gatesFailed(reasons.join(" · "));
}

function publicPathsChanged() {
  // Public pages revalidate every 60 s anyway; this makes a publication visible at once.
  revalidatePath("/", "layout");
}

const NOTICE: Partial<Record<ArticleStatus, string>> = ui.notices.done;

const transitionForm = z.object({
  articleId: id,
  to: z.enum(["APPROVED", "SCHEDULED", "PUBLISHED", "UNPUBLISHED", "REJECTED", "CANDIDATE"]),
  expectedFrom: z
    .enum(["CANDIDATE", "APPROVED", "SCHEDULED", "PUBLISHED", "UNPUBLISHED", "REJECTED"])
    .optional(),
  scheduledAt: z.string().optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function transitionAction(form: FormData): Promise<void> {
  const editor = await requireEditor();
  const fallback = `/admin/story/${str(form.get("articleId"))}`;
  const path = returnPath(form, fallback);
  const parsed = transitionForm.safeParse({
    articleId: str(form.get("articleId")),
    to: str(form.get("to")),
    expectedFrom: str(form.get("expectedFrom")) || undefined,
    scheduledAt: str(form.get("scheduledAt")) || undefined,
    reason: str(form.get("reason")) || undefined,
  });
  if (!parsed.success) back(path, "error", ui.notices.invalidData);
  const input = parsed.data;
  if (input.to === "REJECTED" && (input.reason?.length ?? 0) < 3) {
    back(path, "error", ui.notices.rejectReason);
  }
  let scheduledAt: Date | undefined;
  if (input.to === "SCHEDULED") {
    try {
      scheduledAt = zonedLocalToDate(input.scheduledAt ?? "", getEnv().SCHEDULE_TZ);
    } catch {
      back(path, "error", ui.notices.scheduleTime);
    }
  }
  let outcome: TransitionOutcome;
  try {
    outcome = await transitionArticle(getPrismaClient(), {
      id: input.articleId,
      to: input.to,
      actor: editorActor(editor.id),
      ...(input.expectedFrom && { expectedFrom: input.expectedFrom }),
      ...(scheduledAt && { scheduledAt }),
      ...(input.reason && { reason: input.reason }),
    });
  } catch (e) {
    back(path, "error", errorText(e));
  }
  if (!outcome.allowed) back(path, "error", gateMessage(outcome));
  if (input.to === "PUBLISHED" || input.to === "UNPUBLISHED") publicPathsChanged();
  revalidatePath("/admin", "layout");
  back(path, "ok", NOTICE[input.to] ?? ui.notices.ok);
}

/**
 * Bulk steps of the tray ("Approve all", "Publish all"). The ids come from the page, so
 * a story that lands meanwhile is not moved unseen; each one goes through the same gates and
 * the ones that fail stay where they were.
 */
async function bulkTransition(
  form: FormData,
  from: "CANDIDATE" | "APPROVED",
  to: "APPROVED" | "PUBLISHED",
  done: (n: number) => string,
): Promise<never> {
  const editor = await requireEditor();
  const parsed = z.array(id).min(1).max(100).safeParse(form.getAll("articleId").map(str));
  if (!parsed.success) back("/admin", "error", ui.notices.nothingToMove);
  const prisma = getPrismaClient();
  let moved = 0;
  const failed: string[] = [];
  for (const articleId of new Set(parsed.data)) {
    try {
      const outcome = await transitionArticle(prisma, {
        id: articleId,
        to,
        expectedFrom: from,
        actor: editorActor(editor.id),
      });
      if (outcome.allowed) moved++;
      else failed.push(gateMessage(outcome));
    } catch (e) {
      failed.push(errorText(e));
    }
  }
  if (to === "PUBLISHED" && moved) publicPathsChanged();
  revalidatePath("/admin", "layout");
  if (!failed.length) back("/admin", "ok", done(moved));
  back(
    "/admin",
    moved ? "ok" : "error",
    ui.notices.bulkPartial(done(moved), failed.length, failed[0] ?? ""),
  );
}

export async function approveAllAction(form: FormData): Promise<void> {
  await bulkTransition(form, "CANDIDATE", "APPROVED", ui.notices.approvedN);
}

export async function publishAllAction(form: FormData): Promise<void> {
  await bulkTransition(form, "APPROVED", "PUBLISHED", ui.notices.publishedN);
}

const editForm = z.object({
  articleId: id,
  expectedRevision: z.coerce.number().int().positive(),
  headline: z.string().trim().min(1).max(200),
  dek: z.string().trim().max(400),
  body: z.string().trim().min(1).max(20_000),
  seoTitle: z.string().trim().max(120),
  metaDescription: z.string().trim().max(200),
  keywords: z.string().max(800),
  sectionKey: z.string().min(1),
});

export async function saveArticleAction(form: FormData): Promise<void> {
  const editor = await requireEditor();
  const path = `/admin/story/${str(form.get("articleId"))}`;
  const parsed = editForm.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) {
    back(
      path,
      "error",
      ui.notices.checkFields(parsed.error.issues.map((i) => String(i.path[0])).join(", ")),
    );
  }
  const f = parsed.data;
  const actor = editorActor(editor.id);
  const prisma = getPrismaClient();
  try {
    const current = await prisma.article.findUnique({
      where: { id: f.articleId },
      select: { section: { select: { key: true } } },
    });
    if (current && current.section.key !== f.sectionKey) {
      await changeSection(prisma, { articleId: f.articleId, sectionKey: f.sectionKey }, actor);
    }
    await editTranslation(
      prisma,
      {
        articleId: f.articleId,
        language: DEFAULT_LANGUAGE,
        expectedRevision: f.expectedRevision,
        patch: {
          headline: f.headline,
          dek: f.dek,
          body: f.body.replace(/\r\n/g, "\n"),
          seoTitle: f.seoTitle,
          metaDescription: f.metaDescription,
          keywords: f.keywords
            .split(",")
            .map((k) => k.trim().toLowerCase())
            .filter(Boolean)
            .slice(0, 12),
        },
      },
      actor,
    );
  } catch (e) {
    back(path, "error", errorText(e));
  }
  revalidatePath("/admin", "layout");
  publicPathsChanged();
  back(path, "ok", ui.notices.saved);
}

export async function regenerateImageAction(form: FormData): Promise<void> {
  const editor = await requireEditor();
  const articleId = str(form.get("articleId"));
  const path = returnPath(form, `/admin/story/${articleId}`);
  const scene = str(form.get("scene")).trim();
  if (!id.safeParse(articleId).success) back(path, "error", ui.notices.invalidStory);
  if (scene && scene.length < 10) back(path, "error", ui.notices.sceneTooShort);
  try {
    await getJobs().requestImage({
      articleId,
      createdBy: `user:${editor.id}`,
      force: true,
      ...(scene && { scene }),
    });
  } catch (e) {
    back(path, "error", ui.notices.imageQueueFailed((e as Error).message));
  }
  back(path, "ok", ui.notices.imageQueued);
}

export async function requestBatchAction(): Promise<void> {
  const editor = await requireEditor();
  try {
    await getJobs().requestGeneration({ createdBy: `user:${editor.id}`, force: true });
  } catch (e) {
    back("/admin", "error", ui.notices.batchFailed((e as Error).message));
  }
  back("/admin", "ok", ui.notices.batchStarted);
}

export interface HeadlineState {
  suggestions: string[];
  error?: string;
}

/** Suggestions only: nothing is saved until the editor picks one and saves the story. */
export async function suggestHeadlinesAction(
  _prev: HeadlineState,
  form: FormData,
): Promise<HeadlineState> {
  await requireEditor();
  const articleId = str(form.get("articleId"));
  if (!id.safeParse(articleId).success) return { suggestions: [], error: ui.notices.invalidStory };
  const t = await getPrismaClient().articleTranslation.findFirst({
    where: { articleId, language: DEFAULT_LANGUAGE },
    select: { headline: true, dek: true, body: true },
  });
  if (!t) return { suggestions: [], error: ui.notices.storyNotFound };
  try {
    const { suggestHeadlines } = await import("@pressloom/agent-generator");
    const { DbUsageSink, ModelRouter } = await import("@pressloom/model-router");
    const router = new ModelRouter(getEnv(), {
      sink: new DbUsageSink(getPrismaClient() as unknown as ModelUsageStore),
      timeoutMs: 90_000,
    });
    await router.loadCatalog();
    const model = router.chat("WRITING", {
      temperature: 1,
      maxTokens: 6000,
      reasoningEffort: "low",
    });
    const hint = str(form.get("hint")).trim();
    const suggestions = await suggestHeadlines(model, { ...t, ...(hint && { hint }) });
    return { suggestions };
  } catch (e) {
    return {
      suggestions: [],
      error: ui.notices.modelFailed((e as Error).message.slice(0, 200)),
    };
  }
}

const socialForm = z.object({
  articleId: id,
  expectedRevision: z.coerce.number().int().positive(),
  socialHook: z.string().max(1500),
  socialComment: z.string().max(500),
  instagramCaption: z.string().max(2200),
});

/** Saves the social kit texts as the editor left them (an empty field clears it). */
export async function saveSocialAction(form: FormData): Promise<void> {
  const editor = await requireEditor();
  const path = `/admin/story/${str(form.get("articleId"))}#social`;
  const parsed = socialForm.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) back(path, "error", ui.notices.socialTooLong);
  const f = parsed.data;
  try {
    await editTranslation(
      getPrismaClient(),
      {
        articleId: f.articleId,
        language: DEFAULT_LANGUAGE,
        expectedRevision: f.expectedRevision,
        patch: {
          socialHook: f.socialHook.replace(/\r\n/g, "\n"),
          socialComment: f.socialComment.replace(/\r\n/g, "\n"),
          instagramCaption: f.instagramCaption.replace(/\r\n/g, "\n"),
        },
      },
      editorActor(editor.id),
    );
  } catch (e) {
    back(path, "error", errorText(e));
  }
  revalidatePath("/admin", "layout");
  back(path, "ok", ui.notices.socialSaved);
}

/** Asks the model for the hook and the Instagram caption and saves them as drafts. */
export async function writeSocialAction(form: FormData): Promise<void> {
  const editor = await requireEditor();
  const articleId = str(form.get("articleId"));
  const path = `/admin/story/${articleId}#social`;
  const expectedRevision = Number(str(form.get("expectedRevision")));
  if (!id.safeParse(articleId).success || !Number.isInteger(expectedRevision)) {
    back(path, "error", ui.notices.invalidStory);
  }
  const t = await getPrismaClient().articleTranslation.findFirst({
    where: { articleId, language: DEFAULT_LANGUAGE },
    select: { headline: true, dek: true, body: true },
  });
  if (!t) back(path, "error", ui.notices.storyNotFound);
  let copy: { socialHook: string; instagramCaption: string };
  try {
    const { writeSocialCopy } = await import("@pressloom/agent-generator");
    const { DbUsageSink, ModelRouter } = await import("@pressloom/model-router");
    const router = new ModelRouter(getEnv(), {
      sink: new DbUsageSink(getPrismaClient() as unknown as ModelUsageStore),
      timeoutMs: 90_000,
    });
    await router.loadCatalog();
    const model = router.chat("WRITING", {
      temperature: 0.8,
      maxTokens: 6000,
      reasoningEffort: "low",
    });
    const hint = str(form.get("hint")).trim();
    copy = await writeSocialCopy(model, { ...t, ...(hint && { hint }) });
  } catch (e) {
    back(path, "error", ui.notices.modelFailed((e as Error).message.slice(0, 200)));
  }
  try {
    await editTranslation(
      getPrismaClient(),
      { articleId, language: DEFAULT_LANGUAGE, expectedRevision, patch: copy },
      editorActor(editor.id),
    );
  } catch (e) {
    back(path, "error", errorText(e));
  }
  revalidatePath("/admin", "layout");
  back(path, "ok", ui.notices.socialWritten);
}

export interface SignInState {
  error?: string;
}

export async function signInAction(_prev: SignInState, form: FormData): Promise<SignInState> {
  const parsed = z
    .object({ email: z.email(), password: z.string().min(1).max(200) })
    .safeParse({ email: str(form.get("email")), password: str(form.get("password")) });
  if (!parsed.success) return { error: ui.login.invalid };
  try {
    await getAuth().api.signInEmail({ body: parsed.data });
  } catch {
    return { error: ui.login.wrong };
  }
  redirect("/admin");
}

export async function signOutAction(): Promise<void> {
  const { headers } = await import("next/headers");
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/admin/login");
}

function errorText(e: unknown): string {
  if (e instanceof EditorialError) {
    const map: Partial<Record<EditorialError["code"], string>> = {
      CONCURRENT_MODIFICATION: ui.notices.concurrent,
      NOT_EDITABLE: ui.notices.notEditable,
      NOT_FOUND: ui.notices.notFound,
    };
    return map[e.code] ?? e.message;
  }
  return e instanceof Error ? e.message : String(e);
}

const socialPostForm = z.object({
  articleId: id,
  network: z.enum(["FACEBOOK", "INSTAGRAM"]),
  retry: z.literal("1").optional(),
});

/** "Post on <network>": queues the post; the worker does the rest. */
export async function publishSocialAction(form: FormData): Promise<void> {
  const editor = await requireEditor();
  const articleId = str(form.get("articleId"));
  const path = `/admin/story/${articleId}#social-posting`;
  const parsed = socialPostForm.safeParse({
    articleId,
    network: str(form.get("network")),
    retry: str(form.get("retry")) || undefined,
  });
  if (!parsed.success) back(path, "error", ui.notices.badRequest);
  const { network, retry } = parsed.data;
  const article = await getPrismaClient().article.findFirst({
    where: { id: articleId, deletedAt: null },
    select: { status: true },
  });
  if (article?.status !== "PUBLISHED") {
    back(path, "error", ui.notices.onlyPublished);
  }
  try {
    await getJobs().requestSocialPost({
      articleId,
      network,
      createdBy: `user:${editor.id}`,
      ...(retry && { retry: true }),
    });
  } catch (e) {
    back(path, "error", ui.notices.queueFailed((e as Error).message));
  }
  const name: Record<SocialNetworkName, string> = { FACEBOOK: "Facebook", INSTAGRAM: "Instagram" };
  back(path, "ok", ui.notices.socialQueued(name[network]));
}
