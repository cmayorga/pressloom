import Link from "next/link";
import { homePath, sectionPath, type Locale, type SectionNode } from "@pressloom/content";
import { dict, formatMastheadDate, issueOf, roman } from "@/lib/i18n";
import { legalPath } from "@/lib/legal";
import { adsConfig } from "@/lib/server";
import { site } from "@pressloom/site";
import { CookieSettings } from "./CookieSettings";

interface HeaderProps {
  lang: Locale;
  sections: SectionNode[];
  /** Key of the top-level section the page belongs to. */
  activeSection?: string;
}

/** The site's wordmark (site/): plain parts in ink, accent parts in the brand accent. */
export function Wordmark({ small = false }: { small?: boolean }) {
  return (
    <span className={small ? "wordmark wordmark--small" : "wordmark"}>
      {site.logo ? (
        <img
          className="wordmark__mark"
          src={site.logo.src}
          width={site.logo.width}
          height={site.logo.height}
          alt=""
        />
      ) : null}
      <span>
        {site.wordmark.map((p, i) =>
          p.accent ? (
            <span key={i} className="wordmark__ra">
              {p.text}
            </span>
          ) : (
            p.text
          ),
        )}
      </span>
    </span>
  );
}

/** Newspaper masthead: dateline, wordmark, tagline and the section menu (no JavaScript). */
export function Header({ lang, sections, activeSection }: HeaderProps) {
  const t = dict(lang);
  const now = new Date();
  const { year, issue } = issueOf(now);
  return (
    <header className="masthead">
      <a href="#main" className="skip">
        {t.skip}
      </a>
      <div className="masthead__inner">
        <p className="dateline">
          <span>
            {t.year} {roman(year)} · {t.issue} {issue}
          </span>
          <span className="dateline__date">{formatMastheadDate(now, lang)}</span>
          {t.price ? <span>{t.price}</span> : null}
        </p>
        <Link
          href={homePath(lang)}
          className="masthead__brand"
          aria-label={`${site.name} · ${t.home}`}
        >
          <Wordmark />
        </Link>
        <p className="masthead__tagline">{t.tagline}</p>
      </div>
      <nav aria-label={t.nav} className="sections">
        <ul className="sections__list">
          {sections.map((s) => (
            <li key={s.key} className="sections__item">
              <Link
                href={sectionPath(lang, s.slug)}
                className="sections__link"
                aria-current={activeSection === s.key ? "page" : undefined}
              >
                {s.name}
              </Link>
              {s.children.length > 0 ? (
                <ul className="sections__sub">
                  {s.children.map((c) => (
                    <li key={c.key}>
                      <Link href={sectionPath(lang, c.slug)} className="sections__sublink">
                        {c.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}

/** The satire disclaimer: once, in the footer of every page. */
export function SatireNote({ lang }: { lang: Locale }) {
  return (
    <p className="satire-note" role="note">
      {dict(lang).satireNote}
    </p>
  );
}

export function Footer({ lang, sections }: { lang: Locale; sections: SectionNode[] }) {
  const t = dict(lang);
  // "Configurar cookies" only exists where there is a consent banner (AdSense).
  const cookieChoices = adsConfig().adsense !== null;
  return (
    <footer className="footer">
      <div className="footer__inner">
        <Link href={homePath(lang)} aria-label={`${site.name} · ${t.home}`}>
          <Wordmark small />
        </Link>
        <SatireNote lang={lang} />
        <ul className="footer__links">
          {sections.map((s) => (
            <li key={s.key}>
              <Link href={sectionPath(lang, s.slug)}>{s.name}</Link>
            </li>
          ))}
        </ul>
        <ul className="footer__legal">
          <li>
            <Link href={legalPath(lang, "notice")}>{t.legalNotice}</Link>
          </li>
          <li>
            <Link href={legalPath(lang, "privacy")}>{t.privacy}</Link>
          </li>
          <li>
            <Link href={legalPath(lang, "cookies")}>{t.cookies}</Link>
          </li>
          {cookieChoices ? (
            <li>
              <CookieSettings label={t.cookieSettings} />
            </li>
          ) : null}
        </ul>
        <p className="footer__copy">
          © {new Date().getUTCFullYear()} {site.name}
        </p>
      </div>
    </footer>
  );
}
