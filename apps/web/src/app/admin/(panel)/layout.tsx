import Link from "next/link";
import { requireEditor } from "@/lib/admin/server";
import { signOutAction } from "../actions";
import { AdminNav } from "@/components/admin/AdminNav";
import { AdminBrand } from "@/components/admin/Brand";
import { DEFAULT_LANGUAGE } from "@pressloom/site";
import { ui } from "@/lib/admin/i18n";

export const dynamic = "force-dynamic";

/** Every dashboard page: signed-in editors only. */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const editor = await requireEditor();
  return (
    <>
      <header className="adm-top">
        <Link className="adm-brand" href="/admin">
          <AdminBrand /> · {ui.newsroom}
        </Link>
        <AdminNav
          label={ui.nav.label}
          links={[
            { href: "/admin", label: ui.nav.tray },
            { href: "/admin/history", label: ui.nav.history },
            { href: `/${DEFAULT_LANGUAGE}`, label: ui.nav.site, external: true },
          ]}
        />
        <div className="adm-user">
          <span>{editor.name}</span>
          <form action={signOutAction}>
            <button type="submit">{ui.signOut}</button>
          </form>
        </div>
      </header>
      <main className="adm-main">{children}</main>
    </>
  );
}
