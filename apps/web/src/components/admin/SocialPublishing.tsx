import { publishSocialAction } from "@/app/admin/actions";
import { formatWhen, ui } from "@/lib/admin/i18n";

type Network = "FACEBOOK" | "INSTAGRAM";

/** A network the dashboard offers, from the connector registry. */
export interface NetworkView {
  network: Network;
  label: string;
  /** Why it cannot post yet (null when it can). */
  blocked: string | null;
}

export interface SocialPostView {
  network: Network;
  status: "PENDING" | "PUBLISHING" | "PUBLISHED" | "FAILED";
  permalink: string | null;
  lastError: string | null;
  metrics: unknown;
  metricsAt: Date | null;
  publishedAt: Date | null;
  updatedAt: Date;
}

interface Props {
  articleId: string;
  articleStatus: string;
  posts: SocialPostView[];
  networks: NetworkView[];
  /** Labels of the networks posted to automatically (empty: autopost is off). */
  autopost: string[];
  tz: string;
}

function metricsLine(metrics: unknown): string {
  if (!metrics || typeof metrics !== "object") return "";
  return Object.entries(metrics as Record<string, unknown>)
    .filter(([, v]) => typeof v === "number")
    .map(([k, v]) => `${(v as number).toLocaleString(ui.locale)} ${ui.social.metrics[k] ?? k}`)
    .join(" · ");
}

function PublishButton(props: {
  articleId: string;
  network: Network;
  label: string;
  retry?: boolean;
}) {
  return (
    <form action={publishSocialAction}>
      <input type="hidden" name="articleId" value={props.articleId} />
      <input type="hidden" name="network" value={props.network} />
      {props.retry && <input type="hidden" name="retry" value="1" />}
      <button className={props.retry ? "btn" : "btn-primary"} type="submit">
        {props.retry ? ui.social.retry : ui.social.publishOn(props.label)}
      </button>
    </form>
  );
}

/**
 * Posting on the social networks that have a connector. The worker uses the texts and the
 * portrait image of the kit above; each story goes out at most once per network.
 */
export function SocialPublishing({
  articleId,
  articleStatus,
  posts,
  networks,
  autopost,
  tz,
}: Props) {
  const published = articleStatus === "PUBLISHED";
  return (
    <section className="panel" id="social-posting">
      <h2>{ui.social.title}</h2>
      <p className="hint">
        {ui.social.autopost}{" "}
        <strong>{autopost.length ? autopost.join(", ") : ui.social.autopostOff}</strong>.{" "}
        {ui.social.usesKit}
      </p>
      <ul className="social-list">
        {networks.map(({ network, label, blocked }) => {
          const post = posts.find((p) => p.network === network);
          const stale =
            post?.status === "PUBLISHING" && Date.now() - post.updatedAt.getTime() > 10 * 60_000;
          const canRetry =
            published &&
            !blocked &&
            (post?.status === "FAILED" ||
              stale ||
              (post?.status === "PUBLISHED" && post.lastError));
          return (
            <li key={network} className="social-row">
              <strong>{label}</strong>
              {!post && (
                <>
                  {blocked ? (
                    <span className="hint">{blocked}</span>
                  ) : published ? (
                    <PublishButton articleId={articleId} network={network} label={label} />
                  ) : (
                    <span className="hint">{ui.social.whenPublished}</span>
                  )}
                </>
              )}
              {post?.status === "PUBLISHED" && (
                <span>
                  {post.publishedAt
                    ? ui.social.postedOn(formatWhen(post.publishedAt, tz))
                    : ui.social.posted}
                  {post.permalink && (
                    <>
                      {" · "}
                      <a href={post.permalink} target="_blank" rel="noopener">
                        {ui.social.viewOn(label)}
                      </a>
                    </>
                  )}
                  {metricsLine(post.metrics) && (
                    <span className="social-metrics">
                      {metricsLine(post.metrics)}
                      {post.metricsAt ? ui.social.asOf(formatWhen(post.metricsAt, tz)) : ""}
                    </span>
                  )}
                </span>
              )}
              {(post?.status === "PENDING" || (post?.status === "PUBLISHING" && !stale)) && (
                <span className="hint">{ui.social.publishing}</span>
              )}
              {stale && <span className="hint">{ui.social.halfDone}</span>}
              {post?.status === "FAILED" && (
                <span className="social-error">{ui.social.failed}</span>
              )}
              {post?.lastError && <span className="social-error">{post.lastError}</span>}
              {canRetry && (
                <PublishButton articleId={articleId} network={network} label={label} retry />
              )}
              {post?.status === "PUBLISHED" && articleStatus === "UNPUBLISHED" && (
                <span className="social-error">{ui.social.stillThere(label)}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
