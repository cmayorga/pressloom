import type { Metadata } from "next";
import Link from "next/link";
import { countByStatus, listArticles, type ArticleStatus } from "@pressloom/editorial-engine";
import { first, mediaUrl, sectionLabel, StatusPill } from "@/components/admin/ui";
import { getPrismaClient, scheduleTimeZone } from "@/lib/admin/server";
import { formatWhen, ui } from "@/lib/admin/i18n";
import { mediaBaseUrl } from "@/lib/server";

export const metadata: Metadata = { title: ui.history.title };

const TABS: { key: string; label: string; statuses: ArticleStatus[] }[] = [
  { key: "all", label: ui.history.tabs.all, statuses: [] },
  { key: "published", label: ui.history.tabs.published, statuses: ["PUBLISHED"] },
  { key: "scheduled", label: ui.history.tabs.scheduled, statuses: ["SCHEDULED"] },
  { key: "approved", label: ui.history.tabs.approved, statuses: ["APPROVED"] },
  { key: "candidates", label: ui.history.tabs.candidates, statuses: ["CANDIDATE"] },
  { key: "rejected", label: ui.history.tabs.rejected, statuses: ["REJECTED"] },
  { key: "withdrawn", label: ui.history.tabs.withdrawn, statuses: ["UNPUBLISHED"] },
];
const PAGE = 50;

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.key === first(sp.status)) ?? TABS[0]!;
  const q = first(sp.q)?.slice(0, 100) ?? "";
  const page = Math.max(1, Number(first(sp.p)) || 1);
  const prisma = getPrismaClient();
  const tz = scheduleTimeZone();
  const [{ rows, total }, counts] = await Promise.all([
    listArticles(prisma, {
      statuses: tab.statuses,
      query: q,
      limit: PAGE,
      offset: (page - 1) * PAGE,
    }),
    countByStatus(prisma),
  ]);
  const base = mediaBaseUrl();
  const link = (over: Record<string, string | number>) => {
    const params = new URLSearchParams({ status: tab.key, ...(q && { q }), p: String(page) });
    for (const [k, v] of Object.entries(over)) params.set(k, String(v));
    return `/admin/history?${params}`;
  };
  const countFor = (statuses: ArticleStatus[]) =>
    statuses.length
      ? statuses.reduce((n, s) => n + counts[s], 0)
      : Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <>
      <h1>{ui.history.title}</h1>
      <nav className="tabs" aria-label={ui.history.statusNav}>
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={link({ status: t.key, p: 1 })}
            aria-current={t.key === tab.key ? "page" : undefined}
          >
            {t.label} ({countFor(t.statuses)})
          </Link>
        ))}
      </nav>
      <form className="adm-bar" action="/admin/history">
        <input type="hidden" name="status" value={tab.key} />
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={ui.history.searchPlaceholder}
          aria-label={ui.history.search}
        />
        <button type="submit">{ui.history.search}</button>
      </form>
      {rows.length ? (
        <table className="list">
          <thead>
            <tr>
              <th>{ui.history.cols.image}</th>
              <th>{ui.history.cols.headline}</th>
              <th>{ui.history.cols.status}</th>
              <th>{ui.history.cols.section}</th>
              <th>{ui.history.cols.date}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const src = mediaUrl(base, r.media[0]?.asset.storageKey);
              return (
                <tr key={r.id}>
                  <td>{src ? <img src={src} alt="" loading="lazy" /> : "—"}</td>
                  <td>
                    <Link href={`/admin/story/${r.id}`}>
                      {r.translations[0]?.headline ?? ui.noHeadline}
                    </Link>
                    {r.status === "REJECTED" && r.rejectionReason && (
                      <div className="hint">
                        {ui.history.reason} {r.rejectionReason}
                      </div>
                    )}
                  </td>
                  <td>
                    <StatusPill status={r.status} />
                  </td>
                  <td>{sectionLabel(r.section)}</td>
                  <td>
                    {r.status === "PUBLISHED"
                      ? formatWhen(r.publishedAt, tz)
                      : r.status === "SCHEDULED"
                        ? formatWhen(r.scheduledAt, tz)
                        : formatWhen(r.createdAt, tz)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className="empty">{ui.history.nothing(q)}</p>
      )}
      {total > PAGE && (
        <p className="adm-bar">
          {page > 1 && <Link href={link({ p: page - 1 })}>{ui.history.prev}</Link>}
          <span className="spacer" />
          <span className="hint">
            {ui.history.range((page - 1) * PAGE + 1, Math.min(page * PAGE, total), total)}
          </span>
          <span className="spacer" />
          {page * PAGE < total && <Link href={link({ p: page + 1 })}>{ui.history.next}</Link>}
        </p>
      )}
    </>
  );
}
