import { claimedSession, missingSetup, signedOut } from "../../../lib/auth.ts";
import { json, route } from "../../../lib/http.ts";
import { loadState } from "../../../lib/server.ts";

export const dynamic = "force-dynamic";

export const GET = route(async (req) => {
  if (missingSetup().length) throw signedOut();
  const s = await claimedSession(req);
  if (!s) throw signedOut();
  return json(await loadState(s.id, s.pinVersion)); // loadState compares the PIN version in the same query
});
