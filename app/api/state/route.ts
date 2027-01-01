import { claimedSession, missingSetup, signedOut } from "../../../lib/auth.ts";
import { json, route } from "../../../lib/http.ts";
import { loadState, upToDate } from "../../../lib/server.ts";
import { inSpace, spaceOf } from "../../../lib/space.ts";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  if (missingSetup().length) throw signedOut();
  const s = await claimedSession(req);
  if (!s) throw signedOut();
  const here = await spaceOf(s.id).catch((e) => { if (e.message === "no such person") throw signedOut(); throw e; });
  const have = new URL(req.url).searchParams.get("have");
  return json(await inSpace(here, async () => (have && (await upToDate(s.id, s.pinVersion, have)) ? { same: true } : loadState(s.id, s.pinVersion)))); // loadState compares the PIN version in the same query
});
