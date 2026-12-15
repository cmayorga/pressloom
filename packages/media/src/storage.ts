import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { findRepoRoot, integrationStatus, type Env } from "@pressloom/config";

/** Object storage for licensed media. Keys: media/{assetId}/{version}/… */
export interface MediaStorage {
  readonly kind: "r2" | "local";
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
}

const KEY = /^media\/[0-9a-f-]{36}\/[a-z0-9._/-]{1,200}$/;

export function assertKey(key: string): void {
  if (!KEY.test(key) || key.includes("..") || key.includes("//")) {
    throw new Error(`invalid storage key "${key}"`);
  }
}

/** Long cache: a key never changes content (versions get new keys). */
const CACHE_CONTROL = "public, max-age=31536000, immutable";

export class R2Storage implements MediaStorage {
  readonly kind = "r2" as const;
  private readonly client: S3Client;

  constructor(
    cfg: { accountId: string; accessKeyId: string; secretAccessKey: string },
    private readonly bucket: string,
  ) {
    this.client = new S3Client({
      region: "auto",
      endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    assertKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: CACHE_CONTROL,
      }),
    );
  }

  async delete(key: string): Promise<void> {
    assertKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/** Development only: files on disk, served by the web app under /media. */
export class LocalStorage implements MediaStorage {
  readonly kind = "local" as const;
  readonly root: string;

  constructor(dir: string) {
    this.root = isAbsolute(dir) ? dir : resolve(findRepoRoot(), dir);
  }

  path(key: string): string {
    assertKey(key);
    const p = resolve(this.root, ...key.split("/"));
    if (!p.startsWith(this.root + sep)) throw new Error(`invalid storage key "${key}"`);
    return p;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}

export type StorageStatus =
  { status: "CONFIGURED"; storage: MediaStorage } | { status: "NOT_CONFIGURED"; reason: string };

/**
 * R2 by default, or the server's own disk (MEDIA_STORAGE=local): fine for one server with
 * backups, which is how news.example.com runs. Never a fake store.
 */
export function storageFromEnv(env: Env): StorageStatus {
  if (env.MEDIA_STORAGE === "local") {
    return { status: "CONFIGURED", storage: new LocalStorage(env.MEDIA_LOCAL_DIR) };
  }
  const r2 = integrationStatus(env, "r2");
  if (r2.status !== "CONFIGURED") {
    return { status: "NOT_CONFIGURED", reason: `missing ${r2.missing.join(", ")}` };
  }
  return {
    status: "CONFIGURED",
    storage: new R2Storage(
      {
        accountId: env.R2_ACCOUNT_ID!,
        accessKeyId: env.R2_ACCESS_KEY_ID!,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY!,
      },
      env.R2_BUCKET!,
    ),
  };
}

/** Public base URL readers load media from, or undefined when there is none. */
export function publicMediaBaseUrl(env: Env): string | undefined {
  if (env.MEDIA_STORAGE === "local") return "/media";
  return env.R2_PUBLIC_BASE_URL;
}

export const mediaKey = (assetId: string, version: string, file: string): string =>
  join("media", assetId, version, file).split(sep).join("/");
