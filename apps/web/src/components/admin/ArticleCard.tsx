import Link from "next/link";
import type { EditorArticleRow } from "@pressloom/editorial-engine";
import { transitionAction } from "@/app/admin/actions";
import { DEFAULT_LANGUAGE } from "@pressloom/site";
import { formatWhen, ui } from "@/lib/admin/i18n";
import { mediaUrl, pct, sectionLabel, StatusPill } from "./ui";

interface Props {
  row: EditorArticleRow;
  mediaBase: string | undefined;
  timeZone: string;
  defaultScheduleAt: string;
}

/** One story in the tray, with the quick decisions. Full editing lives on its own page. */
export function ArticleCard({ row, mediaBase, timeZone, defaultScheduleAt }: Props) {
  const t = row.translations[0];
  const hero = row.media[0];
  const src = mediaUrl(mediaBase, hero?.asset.storageKey);
  const altTexts = (hero?.altText ?? {}) as Record<string, string | undefined>;
  const alt = altTexts[DEFAULT_LANGUAGE] ?? Object.values(altTexts)[0] ?? "";
  const gen = (row.generation ?? {}) as {
    critique?: { verdict?: string; issues?: string[] } | null;
    critiqueError?: string;
  };
  const href = `/admin/story/${row.id}`;
  const common = (
    <>
      <input type="hidden" name="articleId" value={row.id} />
      <input type="hidden" name="expectedFrom" value={row.status} />
      <input type="hidden" name="returnTo" value="/admin" />
    </>
  );
  return (
    <article className="card">
      <Link href={href} tabIndex={-1}>
        {src ? (
          <img src={src} alt={alt} loading="lazy" width={1280} height={720} />
        ) : (
          <div className="noimg">{ui.card.noImage}</div>
        )}
      </Link>
      <div className="card-body">
        <div className="meta">
          <StatusPill status={row.status} />
          <span>{sectionLabel(row.section)}</span>
          <span>
            · {ui.humor} {pct(row.humorScore)}
          </span>
          <span>
            · {ui.risk} {pct(row.riskScore)}
          </span>
          {gen.critiqueError && <span className="pill warn">{ui.card.noCritique}</span>}
          {gen.critique?.verdict === "revise" && (
            <span className="pill warn">{ui.card.revised}</span>
          )}
        </div>
        <h3>
          <Link href={href}>{t?.headline ?? ui.noHeadline}</Link>
        </h3>
        {t?.dek && <p className="dek">{t.dek}</p>}
        {row.status === "SCHEDULED" && (
          <div className="meta">
            {ui.card.goesOut} {formatWhen(row.scheduledAt, timeZone)}
          </div>
        )}
      </div>
      <div className="card-actions">
        <Link className="btn" href={href}>
          {ui.card.edit}
        </Link>
        {row.status === "CANDIDATE" && (
          <form action={transitionAction}>
            {common}
            <input type="hidden" name="to" value="APPROVED" />
            <button className="btn-ok" type="submit">
              {ui.card.approve}
            </button>
          </form>
        )}
        {row.status === "APPROVED" && (
          <form action={transitionAction}>
            {common}
            <input type="hidden" name="to" value="PUBLISHED" />
            <button className="btn-ok" type="submit">
              {ui.card.publishNow}
            </button>
          </form>
        )}
        {(row.status === "CANDIDATE" || row.status === "APPROVED") && (
          <details className="inline">
            <summary className="btn">{ui.card.schedule}</summary>
            <form action={transitionAction}>
              {common}
              <input type="hidden" name="to" value="SCHEDULED" />
              <input
                type="datetime-local"
                name="scheduledAt"
                defaultValue={defaultScheduleAt}
                required
                aria-label={ui.card.scheduleLabel}
              />
              <button className="btn-primary" type="submit">
                {ui.card.schedule}
              </button>
            </form>
          </details>
        )}
        {row.status !== "PUBLISHED" && row.status !== "REJECTED" && (
          <details className="inline">
            <summary className="btn btn-bad">{ui.card.reject}</summary>
            <form action={transitionAction}>
              {common}
              <input type="hidden" name="to" value="REJECTED" />
              <input
                type="text"
                name="reason"
                minLength={3}
                maxLength={500}
                required
                placeholder={ui.card.reasonPlaceholder}
                aria-label={ui.card.reasonLabel}
              />
              <button className="btn-bad" type="submit">
                {ui.card.reject}
              </button>
            </form>
          </details>
        )}
      </div>
    </article>
  );
}
