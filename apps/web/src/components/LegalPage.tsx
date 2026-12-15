import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, type Locale } from "@pressloom/content";
import { site } from "@pressloom/site";
import { dict } from "@/lib/i18n";
import { legalInfo, legalPath, legalTexts, type LegalDocKey } from "@/lib/legal";
import { robotsFor } from "@/lib/seo";
import { baseUrl, getContent, isIndexable } from "@/lib/server";
import { Footer, Header } from "./Chrome";

/** Title, canonical (the localized path) and robots of a legal page. */
export async function legalMetadata(
  params: Promise<{ lang: string }>,
  doc: LegalDocKey,
): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return {
    title: `${legalTexts(lang)[doc].title} · ${site.name}`,
    alternates: { canonical: legalPath(lang, doc) },
    robots: robotsFor(isIndexable()),
  };
}

/** A legal text of the site (site/src/legal) inside the newspaper frame. */
export async function LegalPage({
  params,
  doc,
}: {
  params: Promise<{ lang: string }>;
  doc: LegalDocKey;
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const texts = legalTexts(lang);
  const info = legalInfo(lang);
  const sections = await getContent().sectionTree(lang);
  const t = dict(lang);
  const text = texts[doc];
  const field = (value: string | undefined, label: string) =>
    value ? (
      <>{value}</>
    ) : (
      <span className="legal__missing">
        [{label}: {texts.pendingLabel}]
      </span>
    );
  return (
    <>
      <Header lang={lang} sections={sections} />
      <main id="main" className="page">
        <article className="legal">
          <h1>{text.title}</h1>
          <p className="legal__updated">
            {texts.updatedLabel}: {text.updated}
          </p>
          {info.missing.length > 0 ? (
            <p className="legal__pending" role="status">
              {t.legalPending}: {info.missing.join(", ")}.
            </p>
          ) : null}
          {text.render({
            siteName: site.name,
            siteId: site.id,
            host: baseUrl().replace(/^https?:\/\//, ""),
            info,
            paths: pathsOf(lang),
            field,
          })}
        </article>
      </main>
      <Footer lang={lang} sections={sections} />
    </>
  );
}

const pathsOf = (lang: Locale) => ({
  notice: legalPath(lang, "notice"),
  privacy: legalPath(lang, "privacy"),
  cookies: legalPath(lang, "cookies"),
});
