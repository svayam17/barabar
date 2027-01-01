import {
  clearCode, clearCodeTries, clearOldSession, clearPinTries, clearSession, codeCookie, codeMatches, countCodeTry, countPinTry, currentPerson,
  hasCode, hashPin, missingSetup, pinMatches, sessionCookie,
} from "../../../lib/auth.ts";
import { pool, ready } from "../../../lib/db.ts";
import { HttpError, json, readJson, route, sameSite } from "../../../lib/http.ts";
import { PEOPLE } from "../../../lib/people.ts";
import { pinOf } from "../../../lib/server.ts";
import type { Session } from "../../../lib/types.ts";

export const dynamic = "force-dynamic";

async function personStep(): Promise<Session> {
  const { rows } = await pool().query("select id from people where pin_hash is not null");
  const joined = new Set(rows.map((r) => r.id));
  return { step: "person", people: PEOPLE.map((p) => ({ ...p, joined: joined.has(p.id) })) };
}

export const GET = route(async (req) => {
  const missing = missingSetup();
  if (missing.length) return json({ step: "setup", missing } satisfies Session);
  if (await currentPerson(req)) return json({ step: "in" } satisfies Session);
  return json((await hasCode(req)) ? await personStep() : ({ step: "code" } satisfies Session));
});

export const POST = route(async (req) => {
  const body = await readJson(req);
  if (missingSetup().length) throw new HttpError(503, "The app isn't set up yet.");
  await ready();
  if ("code" in body) {
    if (typeof body.code !== "string" || !body.code.trim()) throw new HttpError(400, "Enter the team code.");
    await countCodeTry(req);
    if (!codeMatches(body.code)) throw new HttpError(403, "That team code isn't right.");
    await clearCodeTries(req);
    return json(await personStep(), 200, [await codeCookie()]);
  }
  if (!(await hasCode(req))) throw new HttpError(401, "Enter the team code first.");
  const id = body.person;
  if (typeof id !== "number" || !PEOPLE.some((p) => p.id === id)) throw new HttpError(400, "Choose your name from the list.");
  const pin = pinOf(body.pin);
  await countPinTry(id);
  const find = async () => (await pool().query("select pin_hash, pin_version from people where id = $1", [id])).rows[0];
  let row = await find();
  if (!row.pin_hash) {
    const made = await pool().query("update people set pin_hash = $2 where id = $1 and pin_hash is null returning pin_version", [id, await hashPin(pin)]);
    row = made.rows[0] ? { ...made.rows[0], fresh: true } : await find();
  }
  if (!row.fresh && !(await pinMatches(pin, row.pin_hash))) throw new HttpError(403, "That PIN isn't right.");
  await clearPinTries(id);
  return json({ step: "in" } satisfies Session, 200, [await sessionCookie(id, row.pin_version), clearCode()]);
});

export const DELETE = route(async (req) => {
  sameSite(req);
  return json({ step: "code" } satisfies Session, 200, [clearOldSession(), clearSession(), clearCode()]);
});
