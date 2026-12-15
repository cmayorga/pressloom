import { CopyButton } from "./CopyButton";
import { saveSocialAction, writeSocialAction } from "@/app/admin/actions";
import { ui } from "@/lib/admin/i18n";

interface Props {
  articleId: string;
  revision: number;
  hook: string | null;
  comment: string;
  instagram: string | null;
  hasPhoto: boolean;
  /** Changes when the photo changes, so previews reload. */
  imageVersion: string;
}

const IMAGES = [
  { format: "facebook", label: ui.kit.formats.facebook },
  { format: "square", label: ui.kit.formats.square },
  { format: "portrait", label: ui.kit.formats.portrait },
  { format: "story", label: ui.kit.formats.story },
] as const;

/**
 * Social kit: texts to copy and images to download. Nothing is posted from here: the
 * editor can paste them by hand, and the social posting panel posts them.
 */
export function SocialKit({
  articleId,
  revision,
  hook,
  comment,
  instagram,
  hasPhoto,
  imageVersion,
}: Props) {
  const empty = !hook && !instagram;
  return (
    <section className="panel" id="social">
      <h2>{ui.kit.title}</h2>
      <form action={saveSocialAction}>
        <input type="hidden" name="articleId" value={articleId} />
        <input type="hidden" name="expectedRevision" value={revision} />

        <div className="kit-field">
          <label htmlFor="socialHook">
            {ui.kit.hook} <span className="hint">{ui.kit.hookHint}</span>
          </label>
          <textarea
            id="socialHook"
            name="socialHook"
            rows={7}
            maxLength={1500}
            defaultValue={hook ?? ""}
          />
          <CopyButton targetId="socialHook" label={ui.kit.copy} done={ui.kit.copied} />
        </div>

        <div className="kit-field">
          <label htmlFor="socialComment">
            {ui.kit.comment} <span className="hint">{ui.kit.commentHint}</span>
          </label>
          <textarea
            id="socialComment"
            name="socialComment"
            rows={2}
            maxLength={500}
            defaultValue={comment}
          />
          <CopyButton targetId="socialComment" label={ui.kit.copy} done={ui.kit.copied} />
        </div>

        <div className="kit-field">
          <label htmlFor="instagramCaption">
            {ui.kit.instagram} <span className="hint">{ui.kit.instagramHint}</span>
          </label>
          <textarea
            id="instagramCaption"
            name="instagramCaption"
            rows={8}
            maxLength={2200}
            defaultValue={instagram ?? ""}
          />
          <CopyButton targetId="instagramCaption" label={ui.kit.copy} done={ui.kit.copied} />
        </div>

        <p className="kit-actions">
          <button className="btn-primary" type="submit">
            {ui.kit.save}
          </button>
        </p>
      </form>

      <form action={writeSocialAction} className="kit-ai">
        <input type="hidden" name="articleId" value={articleId} />
        <input type="hidden" name="expectedRevision" value={revision} />
        <input type="text" name="hint" maxLength={300} placeholder={ui.kit.aiHint} />
        <button className="btn" type="submit">
          {empty ? ui.kit.write : ui.kit.rewrite}
        </button>
      </form>
      {!empty && <p className="hint">{ui.kit.rewriteNote}</p>}

      <h3 className="kit-title">{ui.kit.images}</h3>
      {!hasPhoto && <p className="hint">{ui.kit.noPhoto}</p>}
      <div className="kit-images">
        {IMAGES.map((img) => (
          <figure key={img.format} className={`kit-image kit-image--${img.format}`}>
            <a href={`/admin/kit/${articleId}/${img.format}?view=1`} target="_blank" rel="noopener">
              <img
                src={`/admin/kit/${articleId}/${img.format}?view=1&r=${revision}-${imageVersion}`}
                alt={img.label}
                loading="lazy"
              />
            </a>
            <figcaption>
              {img.label}
              <a className="btn" href={`/admin/kit/${articleId}/${img.format}`} download>
                {ui.kit.download}
              </a>
            </figcaption>
          </figure>
        ))}
      </div>
      <p className="hint">{ui.kit.storyTip}</p>
    </section>
  );
}
