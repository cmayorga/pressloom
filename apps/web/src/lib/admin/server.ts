import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { nextCookies } from "better-auth/next-js";
import { createAuth } from "@pressloom/auth";
import { getPrisma } from "@pressloom/database";
import { createJobs, JobClient } from "@pressloom/jobs";
import { getEnv } from "@/lib/server";

/** Dashboard server helpers. Never imported by client components. */

let auth: ReturnType<typeof createAuth> | undefined;
/** Created on first use (not at build time): it needs the secrets in the environment. */
export function getAuth() {
  auth ??= createAuth(getEnv(), getPrisma(getEnv()), { plugins: [nextCookies()] });
  return auth;
}

let jobs: JobClient | undefined;
export function getJobs(): JobClient {
  jobs ??= new JobClient(createJobs(getEnv()));
  return jobs;
}

export const getPrismaClient = () => getPrisma(getEnv());

export interface Editor {
  id: string;
  name: string;
  email: string;
}

/** The signed-in editor, or null. Every user is an editor: public sign-up is closed. */
export const getEditor = cache(async (): Promise<Editor | null> => {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;
  return { id: session.user.id, name: session.user.name, email: session.user.email };
});

/** For pages and server actions: no editor, no access. */
export async function requireEditor(): Promise<Editor> {
  const editor = await getEditor();
  if (!editor) redirect("/admin/login");
  return editor;
}

export const scheduleTimeZone = (): string => getEnv().SCHEDULE_TZ;
