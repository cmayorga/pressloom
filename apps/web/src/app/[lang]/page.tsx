import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { absoluteUrl, homePath, isLocale, sectionPath } from "@pressloom/content";
import { AdSlot } from "@/components/Ad";
import { LeadStory, NumberedList, StoryCard } from "@/components/Cards";
import { Footer, Header } from "@/components/Chrome";
import { dict } from "@/lib/i18n";
import { alternatesFor, homeAlternates, jsonLd, ogLocale, robotsFor, shareImage } from "@/lib/seo";
import { adsConfig, baseUrl, getContent, isIndexable } from "@/lib/server";
import { site } from "@pressloom/site";

export const revalidate = 60;

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const t = dict(lang);
  const image = shareImage(baseUrl(), lang, { kind: "s", slug: "portada" }, t.homeTitle);
  return {
    title: t.homeTitle,
    description: t.homeDescription,
    alternates: alternatesFor(baseUrl(), lang, homeAlternates()),
    robots: robotsFor(isIndexable()),
    openGraph: {
      type: "website",
      siteName: site.name,
      title: t.homeTitle,
      description: t.homeDescription,
      url: absoluteUrl(baseUrl(), homePath(lang)),
      locale: ogLocale(lang),
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: t.homeTitle,
      description: t.homeDescription,
      images: [image.url],
    },
  };
}

export default async function Home({ params }: Props) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = dict(lang);
  const ads = adsConfig();
  const content = getContent();
  const [home, sections] = await Promise.all([content.home(lang), content.sectionTree(lang)]);
  const webSite = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: site.name,
    url: absoluteUrl(baseUrl(), homePath(lang)),
    inLanguage: lang,
  };

  return (
    <>
      <Header lang={lang} sections={sections} />
      <main id="main" className="page">
        <h1 className="visually-hidden">{t.homeTitle}</h1>
        {home.lead ? (
          <section className="front">
            <LeadStory article={home.lead} lang={lang} />
            {home.featured.length > 0 ? (
              <aside className="front__side" aria-labelledby="featured-title">
                <h2 id="featured-title" className="rail__title">
                  {t.featured}
                </h2>
                <NumberedList articles={home.featured} lang={lang} />
                <AdSlot name="sidebar" mode={ads.mode} adsense={ads.adsense} />
              </aside>
            ) : null}
          </section>
        ) : (
          <p className="empty">{t.empty}</p>
        )}

        {home.latest.length > 0 ? (
          <section aria-labelledby="latest-title" className="block">
            <h2 id="latest-title" className="block__title">
              <span>{t.latest}</span>
            </h2>
            <div className="grid">
              {home.latest.map((a) => (
                <StoryCard key={a.articleId} article={a} lang={lang} />
              ))}
            </div>
          </section>
        ) : null}

        {home.latest.length > 0 ? (
          <AdSlot name="feed" mode={ads.mode} adsense={ads.adsense} />
        ) : null}

        {home.rails.map(({ section, articles }) => (
          <section key={section.key} aria-labelledby={`rail-${section.key}`} className="block">
            <h2 id={`rail-${section.key}`} className="block__title">
              <Link href={sectionPath(lang, section.slug)}>{section.name}</Link>
              <Link href={sectionPath(lang, section.slug)} className="block__more">
                {t.readMore} →
              </Link>
            </h2>
            <div className="grid grid--3">
              {articles.map((a) => (
                <StoryCard key={a.articleId} article={a} lang={lang} />
              ))}
            </div>
          </section>
        ))}
      </main>
      <Footer lang={lang} sections={sections} />
      <AdSlot name="anchor" mode={ads.mode} adsense={ads.adsense} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(webSite) }} />
    </>
  );
}
