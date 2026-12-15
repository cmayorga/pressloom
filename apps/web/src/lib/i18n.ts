import type { Locale } from "@pressloom/content";
import { site } from "@pressloom/site";

/**
 * Generic strings of the public site, one dictionary per platform language. A site's voice
 * (tagline, disclaimer, byline…) comes from its profile, which can also override any of these.
 */
const es = {
  edition: "Edición",
  year: "Año",
  issue: "Núm.",
  price: "",
  latestShort: "Última hora",
  readMore: "Sigue leyendo",
  recommended: "Le puede interesar",
  legalNotice: "Aviso legal",
  privacy: "Privacidad",
  cookies: "Cookies",
  cookieSettings: "Configurar cookies",
  legalPending: "Faltan datos por completar en este texto",
  skip: "Saltar al contenido",
  nav: "Secciones",
  home: "Portada",
  latest: "Lo último",
  featured: "Lo más leído",
  related: "Más noticias como esta",
  subsections: "En esta sección",
  published: "Publicado",
  page: "Página",
  prev: "Anterior",
  next: "Siguiente",
  empty: "Todavía no hay noticias publicadas aquí.",
  notFoundTitle: "Página no encontrada",
  notFoundBody: "La página que buscas no existe o ya no está publicada.",
  backHome: "Volver a la portada",
};

type Generic = { [K in keyof typeof es]: string };

const en: Generic = {
  edition: "Edition",
  year: "Year",
  issue: "No.",
  price: "",
  latestShort: "Breaking",
  readMore: "Read more",
  recommended: "You may also like",
  legalNotice: "Legal notice",
  privacy: "Privacy",
  cookies: "Cookies",
  cookieSettings: "Cookie settings",
  legalPending: "Some details in this text are still missing",
  skip: "Skip to content",
  nav: "Sections",
  home: "Front page",
  latest: "Latest",
  featured: "Most read",
  related: "More stories like this",
  subsections: "In this section",
  published: "Published",
  page: "Page",
  prev: "Previous",
  next: "Next",
  empty: "No stories have been published here yet.",
  notFoundTitle: "Page not found",
  notFoundBody: "The page you are looking for does not exist or is no longer published.",
  backHome: "Back to the front page",
};

const GENERIC: Record<Locale, Generic> = { es, en };

export type Dict = Generic & {
  tagline: string;
  homeTitle: string;
  homeDescription: string;
  byline: string;
  satireNote: string;
};

/** The dictionary of one public language: platform strings plus the site's own voice. */
export function dict(lang: Locale): Dict {
  const copy = site.copy[lang];
  if (!copy) throw new Error(`site.copy has no "${lang}" strings`);
  return {
    ...GENERIC[lang],
    ...copy.overrides,
    tagline: copy.tagline,
    homeTitle: copy.homeTitle,
    homeDescription: copy.homeDescription,
    byline: copy.byline,
    satireNote: copy.disclaimer,
  };
}

const intl = (lang: Locale): string => site.intlLocale[lang] ?? lang;
const TIME_ZONE = site.timeZone;

export function formatDate(date: Date, lang: Locale): string {
  return new Intl.DateTimeFormat(intl(lang), {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: TIME_ZONE,
  }).format(date);
}

/** Masthead date: "sábado, 6 de diciembre de 2026". */
export function formatMastheadDate(date: Date, lang: Locale): string {
  return new Intl.DateTimeFormat(intl(lang), {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: TIME_ZONE,
  }).format(date);
}

/** First issue: the masthead counts years and issues from here. */
const FIRST_ISSUE = Date.parse(site.firstIssue);

export function issueOf(date: Date): { year: number; issue: number } {
  const days = Math.max(0, Math.floor((date.getTime() - FIRST_ISSUE) / 86_400_000));
  return { year: Math.floor(days / 365) + 1, issue: days + 1 };
}

const ROMAN: [number, string][] = [
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

export function roman(n: number): string {
  let out = "";
  for (const [v, s] of ROMAN) {
    while (n >= v) {
      out += s;
      n -= v;
    }
  }
  return out;
}

export function formatShortDate(date: Date, lang: Locale): string {
  return new Intl.DateTimeFormat(intl(lang), {
    day: "numeric",
    month: "short",
    timeZone: TIME_ZONE,
  }).format(date);
}
