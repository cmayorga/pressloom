import { z } from "zod";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** A Graph API error, with the token never in the message. */
export class GraphError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: number,
    readonly subcode?: number,
  ) {
    super(message);
    this.name = "GraphError";
  }
}

const graphErrorBody = z.object({
  error: z.object({
    message: z.string(),
    code: z.number().optional(),
    error_subcode: z.number().optional(),
    error_user_msg: z.string().optional(),
  }),
});

export interface GraphOptions {
  token: string;
  /** "v24.0"; undefined uses the app's default version. */
  version?: string | undefined;
  fetch?: FetchLike;
  baseUrl?: string;
}

/**
 * Minimal Graph API client: GET with query params, POST with a form. Every response is
 * validated with Zod; errors become GraphError. The token travels as access_token (query
 * for GET, body for POST) and is scrubbed from any error text.
 */
export class GraphClient {
  private readonly fetch: FetchLike;
  private readonly root: string;

  constructor(private readonly opts: GraphOptions) {
    this.fetch = opts.fetch ?? ((url, init) => fetch(url, init));
    const base = (opts.baseUrl ?? "https://graph.facebook.com").replace(/\/$/, "");
    this.root = opts.version ? `${base}/${opts.version}` : base;
  }

  async get<T>(
    path: string,
    params: Record<string, string>,
    schema: z.ZodType<T>,
    token: string = this.opts.token,
  ): Promise<T> {
    const qs = new URLSearchParams({ ...params, access_token: token });
    return this.send(`${this.root}/${path}?${qs}`, { method: "GET" }, schema, token);
  }

  async post<T>(
    path: string,
    fields: Record<string, string | Blob>,
    schema: z.ZodType<T>,
    token: string = this.opts.token,
  ): Promise<T> {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    form.append("access_token", token);
    return this.send(`${this.root}/${path}`, { method: "POST", body: form }, schema, token);
  }

  private async send<T>(
    url: string,
    init: RequestInit,
    schema: z.ZodType<T>,
    token: string,
  ): Promise<T> {
    const scrub = (s: string) => s.split(token).join("***");
    let res: Response;
    try {
      res = await this.fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
    } catch (err) {
      throw new GraphError(`Graph API unreachable: ${scrub((err as Error).message)}`, 0);
    }
    const body: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const parsed = graphErrorBody.safeParse(body);
      const e = parsed.success ? parsed.data.error : undefined;
      const text = e ? (e.error_user_msg ?? e.message) : `HTTP ${res.status}`;
      throw new GraphError(scrub(text), res.status, e?.code, e?.error_subcode);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new GraphError(`unexpected Graph API response: ${parsed.error.message}`, res.status);
    }
    return parsed.data;
  }
}
