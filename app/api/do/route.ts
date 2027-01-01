import { requirePerson } from "../../../lib/auth.ts";
import { json, readJson, route } from "../../../lib/http.ts";
import { perform } from "../../../lib/server.ts";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const body = await readJson(req);
  const { id, cookies } = await perform(await requirePerson(req), body);
  return json({ ok: true, id }, 200, cookies);
});
