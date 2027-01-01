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
  state: State; me: PersonId; view: View; cameBack: boolean; person(id: PersonId): Person; firstName(id: PersonId): string; nameOf(id: PersonId): string;
  /** `hold`: show the result no sooner than this many ms, so an animation can finish first. */
  /** `onConfirm` gets the server's question when something needs a second yes. */
  run(a: Action, hold?: number, onConfirm?: (question: string) => void): Promise<{ ok: true; id?: string } | null>; refresh(): Promise<void>;
  go(v: View, opts?: { replace?: boolean }): void; back(): void; toast(t: string): void; signOut(): Promise<void>;
}
// crypto.randomUUID needs https, which a phone testing over Wi-Fi may not have
const uuid = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; return [...b].map((x) => x.toString(16).padStart(2, "0")).join("").replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-"); };
/** The same id for the same content, until `done()`. An unchanged retry after a lost reply then can't count twice. */
export function useSendKey() {
  const sent = useRef({ what: "", key: "" });
  return useMemo(() => ({
    keyFor(x: unknown) { const what = JSON.stringify(x); if (sent.current.what !== what) sent.current = { what, key: uuid() }; return sent.current.key; },
    done() { sent.current = { what: "", key: "" }; },
  }), []);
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
  const outNow = useRef(false); outNow.current = out;
  const loaded = useRef(false); // once it has loaded, a hiccup in the database never throws anyone out
  const seq = useRef(0);
  // The screens visited, and which one this is. Back inside the app then never leaves it by mistake.
  const trail = useRef<{ list: string[]; at: number; going: boolean }>({ list: [], at: 0, going: false });
  const [cameBack, setCameBack] = useState(false);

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
    const onHash = () => {
      const t = trail.current, h = location.hash, went = t.going;
      t.going = false;
      const older = !went && t.list[t.at] !== h && t.at > 0 && t.list[t.at - 1] === h, newer = !went && !older && t.list[t.at + 1] === h;
      if (older) t.at--; else if (newer) t.at++; else if (t.list[t.at] !== h) { t.list = went ? [...t.list.slice(0, t.at + 1), h] : [h]; t.at = t.list.length - 1; }
      setCameBack(older); setView(readView());
    };
    trail.current = { list: [location.hash], at: 0, going: false };
    onHash(); refresh();
    // Not while signing in: coming back from another app to paste a UPI ID mustn't skip that step.
    const onShow = () => { if (document.visibilityState === "visible" && !outNow.current) refresh(); };
    const poll = setInterval(onShow, 20000);
    window.addEventListener("hashchange", onHash);
    document.addEventListener("visibilitychange", onShow);
    return () => { clearInterval(poll); window.removeEventListener("hashchange", onHash); document.removeEventListener("visibilitychange", onShow); };
  }, [refresh]);

  const go = useCallback((v: View, opts?: { replace?: boolean }) => {
    const h = hashOf(v), t = trail.current;
    if (h === location.hash) return;
    if (opts?.replace && t.at > 0 && t.list[t.at - 1] === h) return history.back();
    if (opts?.replace) { t.list[t.at] = h; location.replace(h); } else { t.going = true; location.hash = h; }
  }, []);
  const back = useCallback(() => {
    const t = trail.current;
    if (t.at > 0) history.back(); else { t.list[0] = "#/home"; location.replace("#/home"); }
  }, []);
  const run = useCallback(async (a: Action, hold = 0, onConfirm?: (question: string) => void) => {
    const until = Date.now() + hold;
    try {
      const r = await fetch(BASE + "/api/do", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && j.confirm && onConfirm) { onConfirm(j.error); return null; }
      if (!r.ok) { toast(j.error ?? "That didn't save. Try again."); if (r.status === 401) setOut(true); if (r.status === 409) refresh(); return null; }
      if (until > Date.now()) await new Promise((ok) => setTimeout(ok, until - Date.now()));
      await refresh();
      return j as { ok: true; id?: string };
    } catch { toast("No connection. Check your internet and try again."); return null; }
  }, [refresh, toast]);
  const signOut = useCallback(async () => {
    const r = await fetch(BASE + "/api/session", { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return toast("You're still signed in. Check your internet and try again.");
    seq.current++; // drops any refresh already on its way
    loaded.current = false; location.replace("#/home"); setState(null); setOut(true);
  }, [toast]);

  const app = useMemo<App | null>(() => {
    if (!state) return null;
    const byId = new Map(state.people.map((p) => [p.id, p]));
    const person = (id: PersonId) => byId.get(id) ?? { id, name: "Unknown", upi: null, joined: false };
    const firstName = (id: PersonId) => person(id).name.split(" ")[0];
    return { state, me: state.me, view, cameBack, person, firstName, nameOf: (id) => (id === state.me ? "You" : person(id).name), run, refresh, go, back, toast, signOut };
  }, [state, view, cameBack, run, refresh, go, back, toast, signOut]);

  if (out) return <>{signedOut(() => { setOut(false); refresh(); })}</>;
  if (!app) return failed
    ? <main className="page"><div className="empty"><h3>Can't reach Splitright</h3><p className="soft">Check your internet connection.</p><button className="btn dark" onClick={refresh}>Try again</button></div></main>
    : <>{loading}</>;
  return <Ctx.Provider value={app}>{children}{msg && <div className="toast" role="status">{msg}</div>}</Ctx.Provider>;
}
