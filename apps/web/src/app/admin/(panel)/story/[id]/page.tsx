import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { integrationStatus } from "@pressloom/config";
import { defaultLinkComment } from "@pressloom/agent-generator";
import { absoluteUrl, articlePath } from "@pressloom/content";
import {
  allowedTargets,
  ARTICLE_MACHINE,
  getArticleForEditor,
  type ArticleStatus,
} from "@pressloom/editorial-engine";
import { DEFAULT_LANGUAGE, site } from "@pressloom/site";
import { HeadlineSuggester } from "@/components/admin/HeadlineSuggester";
import { SocialKit } from "@/components/admin/SocialKit";
import { SocialPublishing, type NetworkView } from "@/components/admin/SocialPublishing";
import { first, mediaUrl, Notice, pct, STATUS_LABEL, StatusPill } from "@/components/admin/ui";
import { getPrismaClient, scheduleTimeZone } from "@/lib/admin/server";
import { dateToZonedLocal } from "@/lib/admin/time";
import { formatWhen, ui } from "@/lib/admin/i18n";
import {
  autopostNetworks,
  createMetaPublisher,
  isPublicUrl,
  metaConnectors,
  type SocialConnector,
} from "@pressloom/social";
import { baseUrl, getEnv, mediaBaseUrl } from "@/lib/server";
import { regenerateImageAction, saveArticleAction, transitionAction } from "../../../actions";

export const metadata: Metadata = { title: ui.article.title };

interface Generation {
  idea?: { headline?: string; premise?: string; reason?: string };
  critique?: {
    humor?: number;
    risk?: number;
    realPeople?: string[];
    issues?: string[];
    verdict?: string;
  } | null;
  critiqueError?: string;
  imagePrompt?: string;
  models?: Record<string, string>;
  promptVersion?: string;
}

/** The networks with a connector, and why each cannot post from here yet (null when it can). */
function socialNetworks(): { networks: NetworkView[]; autopost: string[] } {
  const env = getEnv();
  const connectors = metaConnectors(createMetaPublisher(env));
  const notPublic = isPublicUrl(baseUrl()) ? null : ui.article.notPublic(baseUrl());
  const list = Object.values(connectors).filter((c): c is SocialConnector => Boolean(c));
  const networks = list.map((c) => {
    const r = integrationStatus(env, c.integration);
    return {
      network: c.network,
      label: c.label,
      blocked:
        r.status === "CONFIGURED" ? notPublic : ui.article.notConfigured(r.missing.join(", ")),
    };
  });
  const auto = new Set(autopostNetworks(env, connectors));
  return { networks, autopost: list.filter((c) => auto.has(c.network)).map((c) => c.label) };
}

export default async function ArticlePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const a = await getArticleForEditor(getPrismaClient(), id);
  if (!a) notFound();
  const t = a.translations[0];
  if (!t) notFound();
  const tz = scheduleTimeZone();
  const base = mediaBaseUrl();
  const gen = (a.generation ?? {}) as Generation;
  const current = a.media.find((m) => m.removedAt === null);
  const previous = a.media.filter((m) => m.removedAt !== null);
  const src = mediaUrl(base, current?.asset.storageKey);
  const targets = allowedTargets(ARTICLE_MACHINE, a.status);
  const publicUrl =
    a.status === "PUBLISHED" && a.section.translations[0]
      ? articlePath(DEFAULT_LANGUAGE, a.section.translations[0].slug, t.slug)
      : null;
  // The link exists before publication: the slug and section are known.
  const storyUrl = a.section.translations[0]
    ? absoluteUrl(baseUrl(), articlePath(DEFAULT_LANGUAGE, a.section.translations[0].slug, t.slug))
    : baseUrl();
  const frozenSection = Boolean(a.publishedAt) || ["PUBLISHED", "UNPUBLISHED"].includes(a.status);
  const defaultSlot = a.scheduledAt
    ? dateToZonedLocal(a.scheduledAt, tz)
    : `${dateToZonedLocal(new Date(Date.now() + 24 * 3600_000), tz).slice(0, 10)}T09:00`;
  const hidden = (
    <>
      <input type="hidden" name="articleId" value={a.id} />
      <input type="hidden" name="expectedFrom" value={a.status} />
    </>
  );

  return (
    <>
      <p className="hint">
        <Link href="/admin">{ui.article.back}</Link>
      </p>
      <h1>{t.headline}</h1>
      <div className="meta" style={{ marginBottom: "1rem" }}>
        <StatusPill status={a.status} />
        <span>
          {ui.article.created} {formatWhen(a.createdAt, tz)}
        </span>
        {a.publishedAt && (
          <span>
            · {ui.article.published} {formatWhen(a.publishedAt, tz)}
          </span>
        )}
        {a.status === "SCHEDULED" && (
          <span>
            · {ui.article.goesOut} {formatWhen(a.scheduledAt, tz)}
          </span>
        )}
        <span>
          · {ui.humor} {pct(a.humorScore)} · {ui.risk} {pct(a.riskScore)}
        </span>
        <span>
          · {ui.article.revision} {t.revision}
        </span>
        {publicUrl && (
          <Link href={publicUrl} target="_blank" rel="noopener">
            {ui.article.viewOnSite}
          </Link>
        )}
      </div>
      <Notice ok={first(sp.ok)} error={first(sp.error)} />
      {a.status === "REJECTED" && a.rejectionReason && (
        <p className="notice error">
          {ui.article.rejected} {a.rejectionReason}
        </p>
      )}

      <div className="editor">
        <div>
          <div className="panel">
            <form action={saveArticleAction}>
              <input type="hidden" name="articleId" value={a.id} />
              <input type="hidden" name="expectedRevision" value={t.revision} />
              <label htmlFor="headline">{ui.article.headline}</label>
              <input
                id="headline"
                name="headline"
                type="text"
                defaultValue={t.headline}
                maxLength={200}
                required
              />
              <label htmlFor="dek">
                {ui.article.dek} <span className="hint">{ui.article.dekHint}</span>
              </label>
              <textarea id="dek" name="dek" defaultValue={t.dek ?? ""} maxLength={400} rows={3} />
              <label htmlFor="body">
                {ui.article.body} <span className="hint">{ui.article.bodyHint}</span>
              </label>
              <textarea id="body" name="body" className="body" defaultValue={t.body} required />
              <label htmlFor="sectionKey">
                {ui.article.section}{" "}
                {frozenSection && <span className="hint">{ui.article.sectionFrozen}</span>}
              </label>
              <select
                id="sectionKey"
                name="sectionKey"
                defaultValue={a.section.key}
                disabled={frozenSection}
              >
                {site.sections.map((top) =>
                  top.children?.length ? (
                    <optgroup key={top.key} label={top.names[DEFAULT_LANGUAGE]?.name}>
                      {top.children.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.names[DEFAULT_LANGUAGE]?.name}
                        </option>
                      ))}
                    </optgroup>
                  ) : (
                    <option key={top.key} value={top.key}>
                      {top.names[DEFAULT_LANGUAGE]?.name}
                    </option>
                  ),
                )}
              </select>
              {frozenSection && <input type="hidden" name="sectionKey" value={a.section.key} />}
              <label htmlFor="seoTitle">
                {ui.article.seoTitle} <span className="hint">{ui.article.seoTitleHint}</span>
              </label>
              <input
                id="seoTitle"
                name="seoTitle"
                type="text"
                defaultValue={t.seoTitle ?? ""}
                maxLength={120}
              />
              <label htmlFor="metaDescription">
                {ui.article.metaDescription}{" "}
                <span className="hint">{ui.article.metaDescriptionHint}</span>
              </label>
              <input
                id="metaDescription"
                name="metaDescription"
                type="text"
                defaultValue={t.metaDescription ?? ""}
                maxLength={200}
              />
              <label htmlFor="keywords">
                {ui.article.keywords} <span className="hint">{ui.article.keywordsHint}</span>
              </label>
              <input
                id="keywords"
                name="keywords"
                type="text"
                defaultValue={t.keywords.join(", ")}
              />
              <p style={{ marginTop: "1rem" }}>
                <button className="btn-primary" type="submit">
                  {ui.article.save}
                </button>
              </p>
            </form>
          </div>
          <SocialKit
            articleId={a.id}
            revision={t.revision}
            hook={t.socialHook}
            comment={t.socialComment ?? defaultLinkComment(storyUrl)}
            instagram={t.instagramCaption}
            hasPhoto={Boolean(current)}
            imageVersion={current?.asset.id.slice(0, 8) ?? "none"}
          />
          <SocialPublishing
            articleId={a.id}
            articleStatus={a.status}
            posts={a.socialPosts}
            {...socialNetworks()}
            tz={tz}
          />
        </div>

        <aside>
          <section className="panel">
            <h2>{ui.article.decide}</h2>
            <div className="stack">
              {targets
                .filter((s) => s !== "SCHEDULED" && s !== "REJECTED")
                .map((s) => (
                  <form key={s} action={transitionAction}>
                    {hidden}
                    <input type="hidden" name="to" value={s} />
                    <button
                      className={
                        s === "UNPUBLISHED" ? "btn-bad" : s === "CANDIDATE" ? "" : "btn-ok"
                      }
                      type="submit"
                    >
                      {s === "APPROVED" && a.status === "SCHEDULED"
                        ? ui.article.unschedule
                        : s === "APPROVED" && a.status === "UNPUBLISHED"
                          ? ui.article.reapprove
                          : (ui.article.actions[s] ?? STATUS_LABEL[s])}
                    </button>
                  </form>
                ))}
              {targets.includes("SCHEDULED") && (
                <form action={transitionAction}>
                  {hidden}
                  <input type="hidden" name="to" value="SCHEDULED" />
                  <label htmlFor="scheduledAt">
                    {ui.article.scheduleIn(tz.split("/").at(-1) ?? tz)}
                  </label>
                  <input
                    id="scheduledAt"
                    type="datetime-local"
                    name="scheduledAt"
                    defaultValue={defaultSlot}
                    required
                  />
                  <button className="btn-primary" type="submit">
                    {a.status === "SCHEDULED" ? ui.article.changeTime : ui.article.schedule}
                  </button>
                </form>
              )}
              {targets.includes("REJECTED") && (
                <form action={transitionAction}>
                  {hidden}
                  <input type="hidden" name="to" value="REJECTED" />
                  <label htmlFor="reason">{ui.article.reject}</label>
                  <textarea
                    id="reason"
                    name="reason"
                    rows={2}
                    minLength={3}
                    maxLength={500}
                    required
                    placeholder={ui.article.rejectPlaceholder}
                  />
                  <button className="btn-bad" type="submit">
                    {ui.article.reject}
                  </button>
                </form>
              )}
            </div>
          </section>

          <section className="panel">
            <h2>{ui.article.headlineBox}</h2>
            <HeadlineSuggester articleId={a.id} targetId="headline" labels={ui.headlines} />
          </section>

          <section className="panel">
            <h2>{ui.article.image}</h2>
            {src ? (
              <img
                src={src}
                alt={
                  (current?.altText as Record<string, string> | undefined)?.[DEFAULT_LANGUAGE] ?? ""
                }
              />
            ) : (
              <p className="hint">{ui.article.noImage}</p>
            )}
            <form action={regenerateImageAction} className="stack" style={{ marginTop: "0.75rem" }}>
              <input type="hidden" name="articleId" value={a.id} />
              <input type="hidden" name="returnTo" value={`/admin/story/${a.id}`} />
              <label htmlFor="scene">
                {ui.article.scene} <span className="hint">{ui.article.sceneHint}</span>
              </label>
              <textarea
                id="scene"
                name="scene"
                rows={4}
                maxLength={1500}
                placeholder={
                  gen.imagePrompt ?? "A hen sitting at a trading desk in an open-plan office."
                }
              />
              <button type="submit" disabled={["PUBLISHED", "UNPUBLISHED"].includes(a.status)}>
                {ui.article.regenerate}
              </button>
            </form>
            {previous.length > 0 && <p className="hint">{ui.article.previous(previous.length)}</p>}
          </section>

          <section className="panel critique">
            <h2>{ui.article.fromGenerator}</h2>
            {gen.idea?.premise && (
              <p>
                <strong>{ui.article.idea}</strong> {gen.idea.premise}
              </p>
            )}
            {gen.critiqueError && <p className="pill warn">{ui.article.critiqueFailed}</p>}
            {gen.critique && (
              <>
                <p>
                  <strong>{ui.article.critique}</strong> {gen.critique.verdict ?? "—"} · {ui.humor}{" "}
                  {pct(gen.critique.humor)} · {ui.risk} {pct(gen.critique.risk)}
                </p>
                {gen.critique.realPeople && gen.critique.realPeople.length > 0 && (
                  <p className="notice error">
                    {ui.article.realPeople} {gen.critique.realPeople.join(", ")}
                  </p>
                )}
                {gen.critique.issues && gen.critique.issues.length > 0 && (
                  <ul>
                    {gen.critique.issues.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
            {gen.models && (
              <p className="hint">
                {Object.entries(gen.models)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(" · ")}
                {gen.promptVersion && ` · prompts ${gen.promptVersion}`}
              </p>
            )}
          </section>

          <section className="panel">
            <h2>{ui.article.log}</h2>
            {a.events.length ? (
              <ul className="events">
                {a.events.map((e, i) => (
                  <li key={i}>
                    {formatWhen(e.createdAt, tz)} ·{" "}
                    {STATUS_LABEL[e.toStatus as ArticleStatus] ?? e.toStatus}
                    {!e.allowed && ui.article.denied} · {e.actor}
                    {e.reason && ` · ${e.reason}`}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">{ui.article.noDecisions}</p>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
