/**
 * Creates a dashboard editor (public sign-up is closed), or resets an editor's password with
 * --reset (closing their open sessions). Prints a generated password once unless
 * EDITOR_PASSWORD is set.
 * Usage: pnpm editor:create <email> "<name>"
 *        pnpm editor:create <email> --reset
 */
import { randomBytes } from "node:crypto";
import { loadEnv } from "@pressloom/config";
import { disconnectPrisma, getPrisma } from "@pressloom/database";
import { createAuth } from "./auth.ts";

const args = process.argv.slice(2).filter((a) => a !== "--");
const reset = args.includes("--reset");
const [email, ...nameParts] = args.filter((a) => !a.startsWith("--"));
const name = nameParts.join(" ").trim() || email?.split("@")[0] || "";
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error(
    'Usage: pnpm editor:create <email> "<name>"   |   pnpm editor:create <email> --reset',
  );
  process.exit(1);
}
const env = loadEnv();
const prisma = getPrisma(env);
const generated = !process.env.EDITOR_PASSWORD;
const password = process.env.EDITOR_PASSWORD ?? randomBytes(15).toString("base64url");
const auth = createAuth(env, prisma, { allowSignUp: true });
try {
  const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (reset) {
    if (!user) {
      console.error(`There is no editor with ${email}.`);
      process.exitCode = 1;
    } else {
      if (password.length < 12) throw new Error("the password needs at least 12 characters");
      // Same hashing Better Auth uses at sign-up.
      const hash = await (await auth.$context).password.hash(password);
      const { count } = await prisma.account.updateMany({
        where: { userId: user.id, providerId: "credential" },
        data: { password: hash },
      });
      if (count === 0) throw new Error("that user has no password sign-in");
      await prisma.session.deleteMany({ where: { userId: user.id } });
      console.log(`Password reset for ${email} (open sessions signed out).`);
      if (generated) console.log(`New password (shown only now): ${password}`);
    }
  } else if (user) {
    console.log(`There is already an editor with ${email}. For a new password: --reset`);
  } else {
    await auth.api.signUpEmail({ body: { email, password, name } });
    console.log(`Editor created: ${email}`);
    if (generated) console.log(`Password (shown only now): ${password}`);
  }
} finally {
  await disconnectPrisma();
}
