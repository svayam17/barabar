import {
  clearCode, clearCodeTries, clearOldSession, clearPinTries, clearSession, codeCookie, codeSpace, countCodeTry, countCreate, countPinTry, currentPerson,
  hashPin, missingSetup, pinMatches, sessionCookie, spaceForCode,
} from "../../../lib/auth.ts";
import { pool, ready } from "../../../lib/db.ts";
import { HttpError, json, readJson, route, sameSite } from "../../../lib/http.ts";
import { createSpace, pinOf } from "../../../lib/server.ts";
import { canCreate, HOME, type Space } from "../../../lib/space.ts";
import type { Session } from "../../../lib/types.ts";

export const dynamic = "force-dynamic";

async function personStep(s: Space): Promise<Session> {
  const { rows } = await pool().query("select id from people where space_id = $1 and pin_hash is not null", [s.id]);
  const joined = new Set(rows.map((r) => r.id));
  return { step: "person", space: s.id === HOME ? "" : s.name, people: [...s.people].map(([id, name]) => ({ id, name, joined: joined.has(id) })) };
}
const codeStep = (): Session => ({ step: "code", create: canCreate() });

export const GET = route(async (req) => {
  const missing = missingSetup();
  if (missing.length) return json({ step: "setup", missing } satisfies Session);
  if (await currentPerson(req)) return json({ step: "in" } satisfies Session);
  const s = await codeSpace(req);
  return json(s ? await personStep(s) : codeStep());
});

export const POST = route(async (req) => {
  const body = await readJson(req);
  if (missingSetup().length) throw new HttpError(503, "The app isn't set up yet.");
  await ready();
  if ("code" in body) {
    if (typeof body.code !== "string" || !body.code.trim()) throw new HttpError(400, "Enter the group code.");
    await countCodeTry(req);
    const s = await spaceForCode(body.code);
    if (!s) throw new HttpError(403, "That code isn't right.");
    await clearCodeTries(req);
    return json(await personStep(s), 200, [await codeCookie(s)]);
  }
  if ("create" in body) {
    if (!canCreate()) throw new HttpError(403, "New groups can't be started right now.");
    const raw = body.create && typeof body.create === "object" ? (body.create as Record<string, unknown>) : {};
    pinOf(raw.pin);
    await countCreate(req);
    const made = await createSpace(raw);
    return json({ step: "in", code: made.code } satisfies Session, 200, [await sessionCookie(made.me, 0), clearCode()]);
  }
  const s = await codeSpace(req);
  if (!s) throw new HttpError(401, "Enter the group code first.");
  const id = body.person;
  if (typeof id !== "number" || !s.people.has(id)) throw new HttpError(400, "Choose your name from the list.");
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
  return json(codeStep(), 200, [clearOldSession(), clearSession(), clearCode()]);
});
