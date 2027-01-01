import { requirePerson } from "../../../lib/auth.ts";
import { json, readJson, route } from "../../../lib/http.ts";
import { perform } from "../../../lib/server.ts";
import { inSpace, spaceOf } from "../../../lib/space.ts";

export const dynamic = "force-dynamic";

export const POST = route(async (req) => {
  const body = await readJson(req);
  const me = await requirePerson(req);
  const { id, cookies } = await inSpace(await spaceOf(me), () => perform(me, body));
  return json({ ok: true, id }, 200, cookies);
});
