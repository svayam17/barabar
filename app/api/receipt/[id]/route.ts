import { requirePerson } from "../../../../lib/auth.ts";
import { route } from "../../../../lib/http.ts";
import { receiptFor } from "../../../../lib/server.ts";

export const dynamic = "force-dynamic";

export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const data = await receiptFor(await requirePerson(req), (await ctx.params).id);
  return new Response(new Uint8Array(data), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
});
