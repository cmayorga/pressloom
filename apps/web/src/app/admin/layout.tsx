import type { Metadata, Viewport } from "next";
import "./admin.css";
import { site } from "@pressloom/site";
import { ADMIN_LANGUAGE, ui } from "@/lib/admin/i18n";

export const metadata: Metadata = {
  title: { default: `${ui.newsroom} · ${site.name}`, template: `%s · ${ui.newsroom} ${site.name}` },
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

/** Root layout of the dashboard (the public site has its own under /[lang]). */
export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang={ADMIN_LANGUAGE}>
      <body className="adm">{children}</body>
    </html>
  );
}
