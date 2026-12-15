import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { Anton, Newsreader, Playfair_Display } from "next/font/google";
import { isLocale } from "@pressloom/content";
import { AdsHead } from "@/components/AdsHead";
import { adsConfig, baseUrl } from "@/lib/server";
import "../globals.css";
import { site } from "@pressloom/site";

// Self-hosted at build time by next/font: no request to Google from the reader's browser.
const display = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});
// Masthead: a heavy high-contrast serif, like the old newspaper titles.
const masthead = Playfair_Display({
  weight: "900",
  subsets: ["latin"],
  variable: "--font-masthead",
  display: "swap",
});
const serif = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
  style: ["normal", "italic"],
});

export function generateMetadata(): Metadata {
  return {
    metadataBase: new URL(baseUrl()),
    applicationName: site.name,
    formatDetection: { telephone: false },
  };
}

export const viewport: Viewport = {
  themeColor: site.theme.paper,
  width: "device-width",
  initialScale: 1,
};

export default async function LangLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <html lang={lang} className={`${display.variable} ${serif.variable} ${masthead.variable}`}>
      <head>
        <style>{`:root{--ink:${site.theme.ink};--paper:${site.theme.paper};--spot:${site.theme.spot};--pink:${site.theme.accent}}`}</style>
        <AdsHead adsense={adsConfig().adsense} />
      </head>
      <body>{children}</body>
    </html>
  );
}
