import Image from "next/image";
import type { ArticleCard } from "@pressloom/content";

interface Props {
  article: ArticleCard;
  size: "lead" | "card" | "thumb";
  priority?: boolean;
  /** Photo caption under the image (the lead and the story page). */
  caption?: string | undefined;
}

const SIZES: Record<Props["size"], string> = {
  lead: "(min-width: 1000px) 820px, 100vw",
  card: "(min-width: 1000px) 300px, (min-width: 640px) 50vw, 100vw",
  thumb: "120px",
};

/** Stored hero photo when one exists; otherwise a typographic block with the section. */
export function Cover({ article, size, priority = false, caption }: Props) {
  if (article.hero) {
    const { hero } = article;
    return (
      <figure className={`cover cover--${size}`}>
        <div className="cover__frame">
          <Image src={hero.url} alt={hero.alt} fill sizes={SIZES[size]} priority={priority} />
        </div>
        {caption ? <figcaption className="cover__caption">{caption}</figcaption> : null}
      </figure>
    );
  }
  return (
    <div className={`cover cover--${size} cover--type`} aria-hidden="true">
      <div className="cover__frame">
        <span className="cover__word">{article.section.name}</span>
      </div>
    </div>
  );
}
