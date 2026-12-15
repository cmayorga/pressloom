import Link from "next/link";
import type { ArticleCard, Locale } from "@pressloom/content";
import { formatShortDate } from "@/lib/i18n";
import { Cover } from "./Cover";

export function Kicker({ article, lang }: { article: ArticleCard; lang: Locale }) {
  return (
    <p className="kicker">
      <span className="kicker__cat">{article.section.name}</span>
      <time dateTime={article.publishedAt.toISOString()} className="kicker__time">
        {formatShortDate(article.publishedAt, lang)}
      </time>
    </p>
  );
}

/** Front-page lead: headline across the top, then the photo and the dek. */
export function LeadStory({ article, lang }: { article: ArticleCard; lang: Locale }) {
  return (
    <article className="lead">
      <Link href={article.path} className="lead__link">
        <Kicker article={article} lang={lang} />
        <h2 className="lead__headline">{article.headline}</h2>
        {article.dek ? <p className="lead__dek">{article.dek}</p> : null}
        {/* Without a photo the headline carries the front page: no empty box. */}
        {article.hero ? <Cover article={article} size="lead" priority /> : null}
      </Link>
    </article>
  );
}

export function StoryCard({ article, lang }: { article: ArticleCard; lang: Locale }) {
  return (
    <article className="card">
      <Link href={article.path} className="card__link">
        <Cover article={article} size="card" />
        <Kicker article={article} lang={lang} />
        <h3 className="card__headline">{article.headline}</h3>
        {article.dek ? <p className="card__dek">{article.dek}</p> : null}
      </Link>
    </article>
  );
}

export function NumberedList({ articles, lang }: { articles: ArticleCard[]; lang: Locale }) {
  return (
    <ol className="numbered">
      {articles.map((a) => (
        <li key={a.articleId} className="numbered__item">
          <Link href={a.path} className="numbered__link">
            <Kicker article={a} lang={lang} />
            <span className="numbered__headline">{a.headline}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
