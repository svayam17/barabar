import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { BASE } from "./base.ts";
import { databaseUrl, pool, ready } from "./db.ts";
import { HttpError } from "./http.ts";
import { PEOPLE } from "./people.ts";
import { HOME, spaceByCode, spaceById, type Space } from "./space.ts";

const SESSION = "bb_session", CODE = "bb_code";
const SESSION_SECONDS = 90 * 86400, CODE_SECONDS = 30 * 60;

export const teamCode = () => (process.env.TEAM_CODE ?? "").trim();
export function missingSetup(): string[] {
  const out: string[] = [];
  if (!databaseUrl()) out.push("DATABASE_URL");
  if (teamCode().length < 6) out.push("TEAM_CODE");
  return out;
}
export const isAdmin = (id: number) => {
  const admin = (process.env.ADMIN_PERSON ?? "").trim().toLowerCase();
  return !!admin && PEOPLE.find((p) => p.id === id)?.name.toLowerCase() === admin;
};

const hash = (s: string) => createHash("sha256").update(s).digest();
const same = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
/** Which set of people a typed code opens, if any. */
export const spaceForCode = async (code: string): Promise<Space | null> => (same(hash(code.trim()), hash(teamCode())) ? spaceById(HOME) : spaceByCode(code));
const stamp = (s: Space) => hash(s.id === HOME ? teamCode() : s.code ?? "").toString("hex").slice(0, 16);

// ---- signed cookies ----
const sign = (secret: string, purpose: string, body: string) =>
  createHmac("sha256", secret).update(`${purpose}:${body}`).digest("base64url");
function unseal(secret: string, purpose: string, token: string | undefined): string[] | null {
  const at = token?.lastIndexOf("~") ?? -1;
  if (!token || at < 0) return null;
  const body = token.slice(0, at);
  if (!same(Buffer.from(token.slice(at + 1)), Buffer.from(sign(secret, purpose, body)))) return null;
  const parts = body.split("~");
  return Number(parts[parts.length - 1]) > Date.now() / 1000 ? parts : null;
}
const seal = (secret: string, purpose: string, parts: (string | number)[], seconds: number) => {
  const body = [...parts, Math.floor(Date.now() / 1000) + seconds].join("~");
  return `${body}~${sign(secret, purpose, body)}`;
};
const cookie = (name: string, value: string, seconds: number, path = BASE) =>
  `${name}=${value}; Path=${path}; Max-Age=${seconds}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
}

export const sessionCookie = async (id: number, pinVersion: number) =>
  cookie(SESSION, seal(await ready(), "session", [id, pinVersion], SESSION_SECONDS), SESSION_SECONDS);
// Tied to the current team code, so changing the code ends any half-finished sign-in.
export const codeCookie = async (s: Space) => {
  const secret = await ready();
  return cookie(CODE, seal(secret, "code", [s.id, stamp(s)], CODE_SECONDS), CODE_SECONDS);
};
export const clearSession = () => cookie(SESSION, "", 0);
/** Sessions made before the app moved to its own path. */
export const clearOldSession = () => cookie(SESSION, "", 0, "/");
export const clearCode = () => cookie(CODE, "", 0);

export async function codeSpace(req: Request): Promise<Space | null> {
  const t = unseal(await ready(), "code", readCookie(req, CODE));
  const s = t && t.length === 3 ? await spaceById(Number(t[0])) : null;
  return s && stamp(s) === t![1] ? s : null;
}
/** What the cookie claims. The PIN version still has to be compared with the database. */
export async function claimedSession(req: Request): Promise<{ id: number; pinVersion: number } | null> {
  const t = unseal(await ready(), "session", readCookie(req, SESSION));
  return t && Number.isInteger(+t[0]) ? { id: +t[0], pinVersion: +t[1] } : null;
}
export const signedOut = () => new HttpError(401, "Sign in again to continue.");
export async function currentPerson(req: Request): Promise<number | null> {
  if (missingSetup().length) return null;
  const s = await claimedSession(req);
  if (!s) return null;
  const { rows } = await pool().query("select 1 from people where id = $1 and pin_version = $2 and pin_hash is not null", [s.id, s.pinVersion]);
  return rows.length ? s.id : null;
}
export async function requirePerson(req: Request): Promise<number> {
  const id = await currentPerson(req);
  if (!id) throw signedOut();
  return id;
}

// ---- PINs ----
const derive = (pin: string, salt: Buffer) => new Promise<Buffer>((ok, no) =>
  scrypt(pin, salt, 32, (e, k) => (e ? no(e) : ok(k))));
export async function hashPin(pin: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(pin, salt)).toString("hex")}`;
}
export async function pinMatches(pin: string, stored: string) {
  const [salt, key] = stored.split(":").map((x) => Buffer.from(x, "hex"));
  return same(await derive(pin, salt), key);
}

// ---- rate limits ----
/** Counts a try before it is checked, so parallel guesses can't slip past the limit. */
async function count(key: string, limit: number, seconds: number, message: string) {
  const { rows } = await pool().query(
    `insert into attempts values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when attempts.reset_at < now() then 1 else attempts.count + 1 end,
       reset_at = case when attempts.reset_at < now() then excluded.reset_at else attempts.reset_at end
     returning count`, [key, seconds]);
  if (rows[0].count > limit) throw new HttpError(429, message);
}
const clear = (...keys: string[]) =>
  pool().query("delete from attempts where key = any($1) or reset_at < now()", [keys]);

// Everyone arriving through soconn.in shares Cloudflare's address, so the Worker adds who it is. It only ever splits
// people apart: the limit across everyone together still holds if somebody makes one up.
const ipOf = (req: Request) =>
  `${(req.headers.get("x-visitor") ?? "").slice(0, 45)}|${(req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown").trim().slice(0, 64)}`;
export async function countCodeTry(req: Request) {
  // Behind the website many people can share one address, so this stays roomy.
  await count(`code:${ipOf(req)}`, 30, 900, "Too many tries. Wait 15 minutes, then try again.");
  await count("code:all", 300, 900, "Too many tries. Wait 15 minutes, then try again.");
}
export async function countCreate(req: Request) {
  await count(`new:${ipOf(req)}`, 5, 86400, "You've started a few groups today. Try again tomorrow.");
  await count("new:all", 100, 86400, "Too many new groups today. Try again tomorrow.");
}
export const clearCodeTries = (req: Request) => clear(`code:${ipOf(req)}`);
export async function countPinTry(id: number) {
  await count(`pin:${id}`, 5, 900, "Too many wrong PINs. Wait 15 minutes, then try again.");
  await count(`pinday:${id}`, 20, 86400, "Too many wrong PINs today. Try again tomorrow, or ask for a PIN reset.");
}
export const clearPinTries = (id: number) => clear(`pin:${id}`, `pinday:${id}`);
