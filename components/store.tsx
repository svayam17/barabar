"use client";
import { BASE } from "@/lib/base";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Action, Currency, PersonId, Person, State } from "@/lib/types";

export type View =
  | { name: "home" } | { name: "groups" } | { name: "group"; id: string } | { name: "people" } | { name: "person"; id: PersonId }
  | { name: "activity" } | { name: "insights" } | { name: "you" } | { name: "expense"; id: string }
  | { name: "expenseForm"; id?: string; groupId?: string; withPerson?: PersonId } | { name: "groupForm"; id?: string }
  | { name: "settle"; groupId?: string; person?: PersonId; from?: PersonId; to?: PersonId; amount?: number; currency?: Currency };

const NUMERIC = new Set(["from", "to", "amount", "person", "withPerson"]);
function readView(): View {
  const [name, q = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const v: Record<string, unknown> = { name: name || "home" };
  for (const [k, val] of new URLSearchParams(q)) v[k] = NUMERIC.has(k) || (k === "id" && name === "person") ? Number(val) : val;
  return v as unknown as View;
}
function hashOf({ name, ...rest }: View): string {
  const q = new URLSearchParams(Object.entries(rest).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)]));
  const s = q.toString(); // not q.size, which needs iOS 17
  return `#/${name}${s ? "?" + s : ""}`;
}

interface App {
  state: State; me: PersonId; view: View; person(id: PersonId): Person; firstName(id: PersonId): string; nameOf(id: PersonId): string;
  /** `hold`: show the result no sooner than this many ms, so an animation can finish first. */
  run(a: Action, hold?: number): Promise<{ ok: true; id?: string } | null>; refresh(): Promise<void>;
  go(v: View, opts?: { replace?: boolean }): void; back(): void; toast(t: string): void; signOut(): Promise<void>;
}
const Ctx = createContext<App | null>(null);
export const useApp = () => useContext(Ctx)!;

export function AppProvider({ children, loading, signedOut }: { children: ReactNode; loading: ReactNode; signedOut: (onIn: () => void) => ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [out, setOut] = useState(false);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<View>({ name: "home" });
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const loaded = useRef(false); // once it has loaded, a hiccup in the database never throws anyone out
  const seq = useRef(0), depth = useRef(0);

  const toast = useCallback((t: string) => { setMsg(t); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(""), 2500); }, []);
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      const r = await fetch(BASE + "/api/state", { cache: "no-store" });
      if (n !== seq.current) return; // a newer refresh is on its way
      if (r.status === 401 || (r.status === 503 && !loaded.current)) { setState(null); setOut(true); return; }
      if (!r.ok) throw new Error();
      setState(await r.json()); loaded.current = true; setOut(false); setFailed(false);
    } catch { if (n === seq.current) setFailed(true); }
  }, []);

  useEffect(() => {
    const onHash = () => { setView(readView()); };
    onHash(); refresh();
    const onShow = () => { if (document.visibilityState === "visible") refresh(); };
    const poll = setInterval(onShow, 20000);
    window.addEventListener("hashchange", onHash);
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(poll); window.removeEventListener("hashchange", onHash); document.removeEventListener("visibilitychange", onShow); };
  }, [refresh]);

  const go = useCallback((v: View, opts?: { replace?: boolean }) => {
    if (opts?.replace) location.replace(hashOf(v)); else { depth.current++; location.hash = hashOf(v); }
  }, []);
  const back = useCallback(() => {
    if (depth.current > 0) { depth.current--; history.back(); } else location.replace("#/home");
  }, []);
  const run = useCallback(async (a: Action, hold = 0) => {
    const until = Date.now() + hold;
    try {
      const r = await fetch(BASE + "/api/do", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast(j.error ?? "That didn't save. Try again."); if (r.status === 401) setOut(true); if (r.status === 409) refresh(); return null; }
      if (until > Date.now()) await new Promise((ok) => setTimeout(ok, until - Date.now()));
      await refresh();
      return j as { ok: true; id?: string };
    } catch { toast("No connection. Check your internet and try again."); return null; }
  }, [refresh, toast]);
  const signOut = useCallback(async () => { await fetch(BASE + "/api/session", { method: "DELETE" }).catch(() => {}); location.replace("#/home"); setState(null); setOut(true); }, []);

  const app = useMemo<App | null>(() => {
    if (!state) return null;
    const byId = new Map(state.people.map((p) => [p.id, p]));
    const person = (id: PersonId) => byId.get(id) ?? { id, name: "Unknown", upi: null, joined: false };
    const firstName = (id: PersonId) => person(id).name.split(" ")[0];
    return { state, me: state.me, view, person, firstName, nameOf: (id) => (id === state.me ? "You" : person(id).name), run, refresh, go, back, toast, signOut };
  }, [state, view, run, refresh, go, back, toast, signOut]);

  if (out) return <>{signedOut(() => { setOut(false); refresh(); })}</>;
  if (!app) return failed
    ? <main className="page"><div className="empty"><h3>Can't reach Splitright</h3><p className="soft">Check your internet connection.</p><button className="btn dark" onClick={refresh}>Try again</button></div></main>
    : <>{loading}</>;
  return <Ctx.Provider value={app}>{children}{msg && <div className="toast" role="status">{msg}</div>}</Ctx.Provider>;
}
