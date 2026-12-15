import type { Metadata } from "next";
import { countByStatus, latestBatches, listArticles } from "@pressloom/editorial-engine";
import { ArticleCard } from "@/components/admin/ArticleCard";
import { first, Notice } from "@/components/admin/ui";
import { getJobs, getPrismaClient, scheduleTimeZone } from "@/lib/admin/server";
import { dateToZonedLocal } from "@/lib/admin/time";
import { formatWhen, ui } from "@/lib/admin/i18n";
import { mediaBaseUrl } from "@/lib/server";
import { approveAllAction, publishAllAction, requestBatchAction } from "../actions";

export const metadata: Metadata = { title: ui.tray.title };

/** Tomorrow at 09:00 in the newsroom's time zone: the default slot to schedule. */
function nextMorning(timeZone: string): string {
  const now = new Date();
  const local = dateToZonedLocal(new Date(now.getTime() + 24 * 3600_000), timeZone);
  return `${local.slice(0, 10)}T09:00`;
}

export default async function TrayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const prisma = getPrismaClient();
  const tz = scheduleTimeZone();
  const [tray, ready, counts, batches, pending] = await Promise.all([
    listArticles(prisma, { statuses: ["CANDIDATE"], limit: 60 }),
    listArticles(prisma, { statuses: ["APPROVED", "SCHEDULED"], limit: 30 }),
    countByStatus(prisma),
    latestBatches(prisma, 3),
    getJobs()
      .pending()
      .catch(() => null),
  ]);
  const mediaBase = mediaBaseUrl();
  const slot = nextMorning(tz);
  const last = batches[0];
  const approved = ready.rows.filter((r) => r.status === "APPROVED");
  return (
    <>
      <h1>{ui.tray.title}</h1>
      <p className="adm-sub">{ui.tray.counts(counts)}</p>
      <Notice ok={first(sp.ok)} error={first(sp.error)} />
      <div className="adm-bar">
        <span>
          {last ? (
            <>
              {ui.tray.lastBatch} <strong>{ui.tray.batchStatus[last.status] ?? last.status}</strong>
              , {last.produced}/{last.requested} {ui.tray.candidates} ·{" "}
              {formatWhen(last.createdAt, tz)}
              {last.error && <span className="hint"> · {last.error.slice(0, 120)}</span>}
            </>
          ) : (
            ui.tray.noBatches
          )}
        </span>
        {pending && (pending.generation > 0 || pending.images > 0) && (
          <span className="pill warn">{ui.tray.queued(pending.generation, pending.images)}</span>
        )}
        {pending === null && <span className="pill warn">{ui.tray.queueDown}</span>}
        <span className="spacer" />
        {tray.rows.length > 1 && (
          <form action={approveAllAction}>
            {tray.rows.map((row) => (
              <input key={row.id} type="hidden" name="articleId" value={row.id} />
            ))}
            <button className="btn" type="submit">
              {ui.tray.approveAll(tray.rows.length)}
            </button>
          </form>
        )}
        <form action={requestBatchAction}>
          <button className="btn-primary" type="submit">
            {ui.tray.anotherBatch}
          </button>
        </form>
      </div>

      {tray.rows.length ? (
        <div className="grid">
          {tray.rows.map((row) => (
            <ArticleCard
              key={row.id}
              row={row}
              mediaBase={mediaBase}
              timeZone={tz}
              defaultScheduleAt={slot}
            />
          ))}
        </div>
      ) : (
        <p className="empty">{ui.tray.empty}</p>
      )}

      {ready.rows.length > 0 && (
        <>
          <div className="adm-head">
            <h2>{ui.tray.ready}</h2>
            <span className="spacer" />
            {approved.length > 1 && (
              <form action={publishAllAction}>
                {approved.map((row) => (
                  <input key={row.id} type="hidden" name="articleId" value={row.id} />
                ))}
                <button className="btn-ok" type="submit">
                  {ui.tray.publishAll(approved.length)}
                </button>
              </form>
            )}
          </div>
          <div className="grid">
            {ready.rows.map((row) => (
              <ArticleCard
                key={row.id}
                row={row}
                mediaBase={mediaBase}
                timeZone={tz}
                defaultScheduleAt={slot}
              />
            ))}
          </div>
        </>
      )}
    </>
  );
}
