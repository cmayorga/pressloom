import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { absoluteUrl, isLocale, sectionPath } from "@pressloom/content";
import { StoryCard } from "@/components/Cards";
import { Footer, Header } from "@/components/Chrome";
import { AdSlot } from "@/components/Ad";
import { dict } from "@/lib/i18n";
import { alternatesFor, ogLocale, robotsFor, shareImage } from "@/lib/seo";
import { adsConfig, baseUrl, getContent, isIndexable } from "@/lib/server";
import { site } from "@pressloom/site";

export const revalidate = 60;

type Props = {
  params: Promise<{ lang: string; section: string }>;
  searchParams: Promise<{ page?: string }>;
};

const pageNumber = (raw: string | undefined): number => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 1;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { lang, section } = await params;
  if (!isLocale(lang)) return {};
  const page = pageNumber((await searchParams).page);
  const data = await getContent().sectionPage(lang, section, page);
  if (!data) return {};
  const title = `${data.section.name} · ${site.name}`;
  const alternates = alternatesFor(baseUrl(), lang, data.alternates);
  return {
    title: data.page > 1 ? `${title} · ${dict(lang).page} ${data.page}` : title,
    ...(data.section.description ? { description: data.section.description } : {}),
    alternates:
      data.page > 1
        ? { ...alternates, canonical: `${alternates.canonical}?page=${data.page}` }
        : alternates,
    robots: robotsFor(isIndexable()),
    openGraph: {
      type: "website",
      siteName: site.name,
      title,
      ...(data.section.description ? { description: data.section.description } : {}),
      url: absoluteUrl(baseUrl(), sectionPath(lang, data.section.slug)),
      locale: ogLocale(lang),
      images: [shareImage(baseUrl(), lang, { kind: "s", slug: data.section.slug }, title)],
    },
    twitter: { card: "summary_large_image" },
  };
}

export default async function SectionPage({ params, searchParams }: Props) {
  const { lang, section } = await params;
  if (!isLocale(lang)) notFound();
  const t = dict(lang);
  const ads = adsConfig();
  const content = getContent();
  const [data, sections] = await Promise.all([
    content.sectionPage(lang, section, pageNumber((await searchParams).page)),
    content.sectionTree(lang),
  ]);
  if (!data) notFound();
  const base = sectionPath(lang, data.section.slug);
  const topKey = data.parent?.key ?? data.section.key;
  // A subsection shows its siblings; a top-level section shows its children.
  const submenu = data.parent
    ? (sections.find((s) => s.key === data.parent?.key)?.children ?? [])
    : data.children;

  return (
    <>
      <Header lang={lang} sections={sections} activeSection={topKey} />
      <main id="main" className="page">
        <header className="section-head">
          {data.parent ? (
            <p className="section-head__parent">
              <Link href={sectionPath(lang, data.parent.slug)}>{data.parent.name}</Link>
            </p>
          ) : null}
          <h1 className="section-head__title">{data.section.name}</h1>
          {data.section.description ? (
            <p className="section-head__desc">{data.section.description}</p>
          ) : null}
          {submenu.length > 0 ? (
            <nav aria-label={t.subsections} className="subnav">
              <ul>
                {submenu.map((c) => (
                  <li key={c.key}>
                    <Link
                      href={sectionPath(lang, c.slug)}
                      aria-current={c.key === data.section.key ? "page" : undefined}
                    >
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </header>
        {data.articles.length === 0 ? (
          <p className="empty">{t.empty}</p>
        ) : (
          <>
            <div className="grid">
              {data.articles.slice(0, 8).map((a) => (
                <StoryCard key={a.articleId} article={a} lang={lang} />
              ))}
            </div>
            {data.articles.length > 8 ? (
              <>
                <AdSlot name="feed" mode={ads.mode} adsense={ads.adsense} />
                <div className="grid">
                  {data.articles.slice(8).map((a) => (
                    <StoryCard key={a.articleId} article={a} lang={lang} />
                  ))}
                </div>
              </>
            ) : null}
          </>
        )}
        {data.totalPages > 1 ? (
          <nav className="pager" aria-label={t.page}>
            {data.page > 1 ? (
              <Link rel="prev" href={data.page === 2 ? base : `${base}?page=${data.page - 1}`}>
                ← {t.prev}
              </Link>
            ) : (
              <span />
            )}
            <span>
              {t.page} {data.page} / {data.totalPages}
            </span>
            {data.page < data.totalPages ? (
              <Link rel="next" href={`${base}?page=${data.page + 1}`}>
                {t.next} →
              </Link>
            ) : (
              <span />
            )}
          </nav>
        ) : null}
      </main>
      <Footer lang={lang} sections={sections} />
      <AdSlot name="anchor" mode={ads.mode} adsense={ads.adsense} />
    </>
  );
}
