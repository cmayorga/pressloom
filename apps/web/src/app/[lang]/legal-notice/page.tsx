import { LegalPage, legalMetadata } from "@/components/LegalPage";

/** Served at the localized segment too (site/: legalSlugs), through the proxy. */
export const revalidate = 3600;

type Props = { params: Promise<{ lang: string }> };

export const generateMetadata = ({ params }: Props) => legalMetadata(params, "notice");

export default function LegalNoticePage({ params }: Props) {
  return <LegalPage params={params} doc="notice" />;
}
