import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getEditor } from "@/lib/admin/server";
import { LoginForm } from "@/components/admin/LoginForm";
import { AdminBrand } from "@/components/admin/Brand";
import { ui } from "@/lib/admin/i18n";

export const metadata: Metadata = { title: ui.login.title };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getEditor()) redirect("/admin");
  return (
    <main className="login">
      <h1>
        <AdminBrand /> · {ui.newsroom}
      </h1>
      <p className="adm-sub">
        {ui.login.lead} <code>pnpm editor:create</code>.
      </p>
      <LoginForm labels={ui.login} />
    </main>
  );
}
