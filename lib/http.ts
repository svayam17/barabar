import { SITES } from "./base.ts";

export class HttpError extends Error {
  status: number;
  confirm: boolean; // true: the person may say "do it anyway"
  constructor(status: number, message: string, confirm = false) { super(message); this.status = status; this.confirm = confirm; }
}

export function json(body: unknown, status = 200, cookies: string[] = []): Response {
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

/** Wraps a route handler so every failure becomes a plain JSON message. */
export function route<A extends unknown[]>(fn: (req: Request, ...rest: A) => Promise<Response>) {
  return async (req: Request, ...rest: A): Promise<Response> => {
    try {
      return await fn(req, ...rest);
    } catch (e) {
      if (e instanceof HttpError) return json(e.confirm ? { error: e.message, confirm: true } : { error: e.message }, e.status);
      console.error(e);
      const code = String((e as { code?: string }).code ?? "");
      const offline = /^(ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|08|28|3D|53|57)/.test(code) || /timeout|terminated/i.test((e as Error).message ?? "");
      return offline
        ? json({ error: "Can't reach the database. Try again in a moment." }, 503)
        : json({ error: "Something went wrong on the server. Nothing was saved." }, 500);
    }
  };
}

/** Only pages on this site may change anything. */
export function sameSite(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  let from = "";
  try { from = new URL(origin ?? "").host; } catch { /* handled below */ }
  if (!from || (from !== host && !SITES.includes(from))) throw new HttpError(403, "That request didn't come from this app.");
}

const LIMIT = 3 * 1024 * 1024;
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  sameSite(req);
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json"))
    throw new HttpError(415, "Send this as JSON.");
  const tooBig = () => new HttpError(413, "That's too large to send. Try a smaller photo.");
  if (Number(req.headers.get("content-length") ?? 0) > LIMIT) throw tooBig();
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMIT) { await reader.cancel(); throw tooBig(); }
    parts.push(value);
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch { /* handled below */ }
  throw new HttpError(400, "That request couldn't be read.");
}
