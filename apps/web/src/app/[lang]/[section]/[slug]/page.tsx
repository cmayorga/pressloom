import { Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { absoluteUrl, homePath, isLocale, paragraphs, sectionPath } from "@pressloom/content";
import { AdSlot } from "@/components/Ad";
import { NumberedList, StoryCard } from "@/components/Cards";
import { Footer, Header } from "@/components/Chrome";
import { Cover } from "@/components/Cover";
import { inArticleSlots } from "@/lib/ads";
import { dict, formatDate } from "@/lib/i18n";
import { alternatesFor, heroVersion, jsonLd, ogLocale, robotsFor, shareImage } from "@/lib/seo";
import { adsConfig, baseUrl, getContent, isIndexable } from "@/lib/server";
import { site } from "@pressloom/site";

export const revalidate = 60;

type Props = { params: Promise<{ lang: string; section: string; slug: string }> };

async function load(lang: string, slug: string) {
  if (!isLocale(lang)) return null;
  return getContent().article(lang, slug);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  const a = await load(lang, slug);
  if (!a || !isLocale(lang)) return {};
  const title = a.seoTitle ?? a.headline;
  const description = a.metaDescription ?? a.dek ?? undefined;
  const url = absoluteUrl(baseUrl(), a.path);
  const image = shareImage(
    baseUrl(),
    lang,
    { kind: "a", slug: a.slug, version: heroVersion(a.hero?.url) },
    a.hero?.alt ?? a.headline,
  );
  const ogTitle = a.ogTitle ?? title;
  const ogDescription = a.ogDescription ?? description;
  return {
    title: `${title} · ${site.name}`,
    ...(description ? { description } : {}),
    ...(a.keywords.length > 0 ? { keywords: a.keywords } : {}),
    alternates: alternatesFor(baseUrl(), lang, a.alternates),
    robots: robotsFor(isIndexable()),
    openGraph: {
      type: "article",
      siteName: site.name,
      url,
      title: ogTitle,
      ...(ogDescription ? { description: ogDescription } : {}),
      locale: ogLocale(lang),
      publishedTime: a.publishedAt.toISOString(),
      modifiedTime: a.updatedAt.toISOString(),
      section: a.topSection.name,
      tags: a.keywords,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      ...(ogDescription ? { description: ogDescription } : {}),
      images: [image.url],
    },
  };
}

export default async function ArticlePage({ params }: Props) {
  const { lang, section, slug } = await params;
  if (!isLocale(lang)) notFound();
  const a = await load(lang, slug);
  if (!a) notFound();
  // One canonical URL per article: a stale or wrong section segment redirects.
  if (section !== a.section.slug) permanentRedirect(a.path);

  const t = dict(lang);
  const ads = adsConfig();
  const content = getContent();
  const [sections, home] = await Promise.all([content.sectionTree(lang), content.home(lang)]);
  const latest = [home.lead, ...home.featured, ...home.latest]
    .filter((x) => x !== null && x.articleId !== a.articleId)
    .slice(0, 5) as NonNullable<typeof home.lead>[];
  const url = absoluteUrl(baseUrl(), a.path);
  const body = paragraphs(a.body);
  const slots = new Set(inArticleSlots(body.length, ads.every));

  // Satire is declared to machines too: schema.org has no "satire" type for NewsArticle,
  // so the page uses SatiricalArticle (a CreativeWork subtype) instead of NewsArticle.
  const ld = {
    "@context": "https://schema.org",
    "@type": "SatiricalArticle",
    headline: a.headline,
    ...(a.dek ? { description: a.dek } : {}),
    inLanguage: lang,
    datePublished: a.publishedAt.toISOString(),
    dateModified: a.updatedAt.toISOString(),
    articleSection: a.topSection.name,
    mainEntityOfPage: url,
    url,
    ...(a.hero ? { image: [a.hero.url] } : {}),
    author: { "@type": "Organization", name: site.name },
    publisher: {
      "@type": "Organization",
      name: site.name,
      url: absoluteUrl(baseUrl(), homePath(lang)),
    },
  };
  const crumbs = [
    { name: site.name, item: absoluteUrl(baseUrl(), homePath(lang)) },
    ...(a.topSection.key !== a.section.key
      ? [
          {
            name: a.topSection.name,
            item: absoluteUrl(baseUrl(), sectionPath(lang, a.topSection.slug)),
          },
        ]
      : []),
    { name: a.section.name, item: absoluteUrl(baseUrl(), sectionPath(lang, a.section.slug)) },
    { name: a.headline, item: url },
  ];
  const crumbsLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })),
  };

  return (
    <>
      <Header lang={lang} sections={sections} activeSection={a.topSection.key} />
      <main id="main" className="page page--article">
        <div className="article-layout">
          <article className="story">
            <header className="story__head">
              <nav aria-label="breadcrumb" className="crumbs">
                <Link href={homePath(lang)}>{site.name}</Link>
                {a.topSection.key !== a.section.key ? (
                  <>
                    <span aria-hidden="true">›</span>
                    <Link href={sectionPath(lang, a.topSection.slug)}>{a.topSection.name}</Link>
                  </>
                ) : null}
                <span aria-hidden="true">›</span>
                <Link href={sectionPath(lang, a.section.slug)}>{a.section.name}</Link>
              </nav>
              <p className="kicker kicker--story">
                <span className="kicker__cat">{a.section.name}</span>
              </p>
              <h1 className="story__headline">{a.headline}</h1>
              {a.dek ? <p className="story__dek">{a.dek}</p> : null}
              <p className="story__meta">
                <span className="story__byline">{t.byline}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {t.published}{" "}
                  <time dateTime={a.publishedAt.toISOString()}>
                    {formatDate(a.publishedAt, lang)}
                  </time>
                </span>
              </p>
            </header>

            {a.hero ? <Cover article={a} size="lead" priority caption={a.hero.alt} /> : null}

            <div className="story__body">
              {body.map((p, i) => (
                <Fragment key={i}>
                  <p>{p}</p>
                  {slots.has(i) ? (
                    <AdSlot name="in-article" mode={ads.mode} adsense={ads.adsense} />
                  ) : null}
                </Fragment>
              ))}
              <p className="story__end" aria-hidden="true">
                ■
              </p>
            </div>
          </article>

          <aside className="rail" aria-labelledby="rail-title">
            <h2 id="rail-title" className="rail__title">
              {t.latestShort}
            </h2>
            <NumberedList articles={latest} lang={lang} />
            <div className="rail__sticky">
              <AdSlot name="sidebar" mode={ads.mode} adsense={ads.adsense} />
            </div>
          </aside>
        </div>

        {a.related.length > 0 ? (
          <section aria-labelledby="related-title" className="block">
            <h2 id="related-title" className="block__title">
              <span>{t.related}</span>
            </h2>
            <div className="grid">
              {a.related.map((r) => (
                <StoryCard key={r.articleId} article={r} lang={lang} />
              ))}
            </div>
          </section>
        ) : null}
        <AdSlot name="recommended" mode={ads.mode} adsense={ads.adsense} />
      </main>
      <Footer lang={lang} sections={sections} />
      <AdSlot name="anchor" mode={ads.mode} adsense={ads.adsense} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(ld) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(crumbsLd) }} />
    </>
  );
}
