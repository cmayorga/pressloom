import { getAuth } from "@/lib/admin/server";

export const dynamic = "force-dynamic";

// Better Auth endpoints (sign-in, sign-out, session). Sign-up is disabled in createAuth.
export const GET = (request: Request) => getAuth().handler(request);
export const POST = (request: Request) => getAuth().handler(request);
