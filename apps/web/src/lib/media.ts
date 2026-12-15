import "server-only";
import { readFile } from "node:fs/promises";
import { isAbsolute, resolve, sep } from "node:path";
import { findRepoRoot } from "@pressloom/config";
import { getEnv, isLocalMedia } from "./server";

/** Same shape as the media package's storage keys, without the leading "media/". */
const KEY = /^[0-9a-f-]{36}\/[0-9a-f]{12}\/w\d{2,4}\.webp$/;

/**
 * Reads a published WebP variant from local storage. `key` may carry
 * the "media/" prefix of storage keys. Returns null for anything that is not a variant.
 */
export async function readLocalVariant(key: string): Promise<Buffer | null> {
  if (!isLocalMedia()) return null;
  const clean = key.replace(/^\/?(media\/)+/, "");
  if (!KEY.test(clean)) return null;
  const dir = getEnv().MEDIA_LOCAL_DIR;
  const root = resolve(isAbsolute(dir) ? dir : resolve(findRepoRoot(), dir), "media");
  const file = resolve(root, ...clean.split("/"));
  if (!file.startsWith(root + sep)) return null;
  try {
    return await readFile(file);
  } catch {
    return null;
  }
}

/** Bytes of a hero image from its public URL: local files or our R2 bucket. */
export async function heroBytes(url: string): Promise<Buffer | null> {
  if (url.startsWith("/media/")) return readLocalVariant(url.slice("/media/".length));
  const base = getEnv().R2_PUBLIC_BASE_URL;
  if (!base || !url.startsWith(base)) return null; // only our own bucket
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
}
