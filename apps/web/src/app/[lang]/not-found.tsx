import Link from "next/link";
import { DEFAULT_LANGUAGE } from "@pressloom/site";
import { Wordmark } from "@/components/Chrome";
import { dict } from "@/lib/i18n";

/** Rendered inside the [lang] root layout (without the route's params: default language). */
export default function NotFound() {
  const t = dict(DEFAULT_LANGUAGE);
  return (
    <main id="main" className="page notfound">
      <p>
        <Wordmark small />
      </p>
      <h1 className="notfound__title">404</h1>
      <p>{t.notFoundBody}</p>
      <p className="notfound__links">
        <Link href={`/${DEFAULT_LANGUAGE}`}>{t.backHome}</Link>
      </p>
    </main>
  );
}
