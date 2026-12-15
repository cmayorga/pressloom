import type { ArticleStatus } from "@pressloom/editorial-engine";
import { ui } from "@/lib/admin/i18n";

export const STATUS_LABEL: Record<ArticleStatus, string> = ui.status;

export function StatusPill({ status }: { status: ArticleStatus }) {
  return <span className={`pill ${status}`}>{STATUS_LABEL[status]}</span>;
}

/** ?ok= / ?error= notices set by the server actions. */
export function Notice({ ok, error }: { ok?: string | undefined; error?: string | undefined }) {
  if (error)
    return (
      <p className="notice error" role="alert">
        {error}
      </p>
    );
  if (ok)
    return (
      <p className="notice ok" role="status">
        {ok}
      </p>
    );
  return null;
}

export const pct = (v: unknown): string =>
  v === null || v === undefined ? "—" : `${Math.round(Number(v) * 100)}%`;

export function mediaUrl(base: string | undefined, key: string | null | undefined): string | null {
  if (!base || !key) return null;
  return `${base.replace(/\/$/, "")}/${key.replace(/^\//, "")}`;
}

export function sectionLabel(section: {
  translations: { name: string }[];
  parent: { translations: { name: string }[] } | null;
}): string {
  const name = section.translations[0]?.name ?? "?";
  const parent = section.parent?.translations[0]?.name;
  return parent ? `${parent} › ${name}` : name;
}

export const first = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? v[0] : v;
