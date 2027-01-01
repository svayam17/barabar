"use client";
import { BASE } from "@/lib/base";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { story } from "@/lib/story";
import type { Action, Activity, Currency, PersonId, Person, State } from "@/lib/types";
import { glide, remember } from "./glide";
import { centre, petals } from "./petals";
import { Avatar } from "./ui";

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
  state: State; me: PersonId; view: View; cameBack: boolean; /** the phone already animated this, with a swipe from the edge */ swiped: boolean; person(id: PersonId): Person; firstName(id: PersonId): string; nameOf(id: PersonId): string;
  /** `hold`: show the result no sooner than this many ms, so an animation can finish first. */
  /** `onConfirm` gets the server's question when something needs a second yes. */
  run(a: Action, hold?: number, onConfirm?: (question: string) => void): Promise<{ ok: true; id?: string } | null>; refresh(): Promise<void>;
  go(v: View, opts?: { replace?: boolean }): void; back(): void; toast(t: string): void; /** a big tick for a payment */ cheer(title: string, text: string): void; signOut(): Promise<void>;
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
/** When each expense that arrived while the app was open got here, so its row can light up. */
const arrivals = new Map<string, number>();
export const justArrived = (id: string) => Date.now() - (arrivals.get(id) ?? 0) < 5000;

// The last thing this phone showed, so the app opens with it at once and then catches up. Signing out removes it.
const KEPT = "splitright-kept-1";
const kept = (): State | null => { try { const s = JSON.parse(localStorage.getItem(KEPT) ?? "null"); return s?.print && s.me && Array.isArray(s.expenses) ? s : null; } catch { return null; } };
const keep = (s: State | null) => { try { if (s) localStorage.setItem(KEPT, JSON.stringify(s)); else localStorage.removeItem(KEPT); } catch { /* private browsing, or full */ } };

// How long to wait before asking "anything new?" again: often while the app is being used, less once it just lies there.
const pace = (idle: number) => (idle < 120_000 ? 3000 : idle < 600_000 ? 8000 : 30_000);

const Ctx = createContext<App | null>(null);
export const useApp = () => useContext(Ctx)!;

export function AppProvider({ children, loading, signedOut }: { children: ReactNode; loading: ReactNode; signedOut: (onIn: () => void) => ReactNode }) {
  const [state, setState] = useState<State | null>(null);
  const [out, setOut] = useState(false);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState<View>({ name: "home" });
  const [msg, setMsg] = useState("");
  const [news, setNews] = useState<{ key: string; text: string; to: View; by: PersonId } | null>(null);
  const [cheered, setCheered] = useState<{ key: number; title: string; text: string } | null>(null);
  const newsTimer = useRef<ReturnType<typeof setTimeout>>(undefined), cheerTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const now = useRef<State | null>(null); // what is on screen
  const acting = useRef(0); // saves on their way; their own refresh shows the result
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const outNow = useRef(false); outNow.current = out;
  const loaded = useRef(false); // once it has loaded, a hiccup in the database never throws anyone out
  const seq = useRef(0);
  // The screens visited, and which one this is. Back inside the app then never leaves it by mistake.
  const trail = useRef<{ list: string[]; at: number; going: boolean }>({ list: [], at: 0, going: false });
  const [cameBack, setCameBack] = useState(false), [swiped, setSwiped] = useState(false);

  const toast = useCallback((t: string) => { setMsg(t); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(""), 2500); }, []);
  const cheer = useCallback((title: string, text: string) => {
    setCheered({ key: Date.now(), title, text }); petals(centre(), 34);
    clearTimeout(cheerTimer.current); cheerTimer.current = setTimeout(() => setCheered(null), 1900);
  }, []);
  /** Puts a newer state on screen and says what other people did. */
  const take = useCallback((next: State) => {
    const old = now.current;
    if (old) remember(true);
    now.current = next; setState(next);
    setTimeout(() => { if (now.current === next) keep(next); }, 400); // out of the way of the animation
    if (!old || old.me !== next.me) return;
    const had = new Set(old.expenses.map((e) => e.id)), t = Date.now();
    for (const e of next.expenses) if (!had.has(e.id)) arrivals.set(e.id, t);
    const told = new Set(old.activity.map((a) => a.id)), since = Date.parse(old.activity[0]?.at ?? "") - 60_000 || 0; // joining a group brings its old history along
    const fresh = next.activity.filter((a) => a.by !== next.me && !told.has(a.id) && Date.parse(a.at) > since);
    if (!fresh.length) return;
    const first = (id: PersonId) => next.people.find((p) => p.id === id)?.name.split(" ")[0] ?? "Someone";
    const toMe = (a: Activity) => a.type === "settled" && !!next.expenses.find((e) => e.id === a.expenseId)?.shares[next.me];
    const top = fresh.find(toMe) ?? fresh[0], text = story(top, next, first);
    setNews({ key: top.id, by: top.by, text: fresh.length > 1 ? `${text}, and ${fresh.length - 1} more` : text, to: fresh.length === 1 && top.expenseId ? { name: "expense", id: top.expenseId } : { name: "activity" } });
    if (toMe(top)) petals(centre(0.12), 22, 0.8);
    clearTimeout(newsTimer.current); newsTimer.current = setTimeout(() => setNews(null), 5000);
  }, []);
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      const r = await fetch(`${BASE}/api/state${now.current ? `?have=${now.current.print}` : ""}`, { cache: "no-store" });
      if (n !== seq.current) return; // a newer refresh is on its way
      if (r.status === 401 || (r.status === 503 && !loaded.current)) { now.current = null; keep(null); setState(null); setOut(true); return; }
      if (!r.ok) throw new Error();
      const j = await r.json();
      if (n !== seq.current) return;
      if (!j.same) take(j);
      loaded.current = true; setOut(false); setFailed(false);
    } catch { if (n === seq.current) setFailed(true); }
  }, [take]);

  useEffect(() => {
    // Swiping back from the edge is animated by the phone itself; a second slide on top of it would look broken.
    let edge = 0;
    const onEdge = (e: TouchEvent) => { const x = e.touches[0].clientX; edge = x < 32 || x > innerWidth - 32 ? Date.now() : 0; };
    const onPop = (e: PopStateEvent) => { if ((e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition) edge = Date.now(); };
    const onHash = () => {
      const t = trail.current, h = location.hash, went = t.going;
      t.going = false;
      const older = !went && t.list[t.at] !== h && t.at > 0 && t.list[t.at - 1] === h, newer = !went && !older && t.list[t.at + 1] === h;
      if (older) t.at--; else if (newer) t.at++; else if (t.list[t.at] !== h) { t.list = went ? [...t.list.slice(0, t.at + 1), h] : [h]; t.at = t.list.length - 1; }
      setCameBack(older); setSwiped(!went && Date.now() - edge < 1500); edge = 0; setView(readView());
    };
    trail.current = { list: [location.hash], at: 0, going: false };
    onHash();
    const last = now.current ?? kept();
    if (last && !now.current) { now.current = last; loaded.current = true; setState(last); }
    refresh();
    // Not while signing in: coming back from another app to paste a UPI ID mustn't skip that step.
    let touched = Date.now(), asked = Date.now(), wait: ReturnType<typeof setTimeout>, gone = false;
    const plan = () => { clearTimeout(wait); if (!gone) wait = setTimeout(look, pace(Date.now() - touched)); };
    async function look() {
      if (document.visibilityState === "visible" && !outNow.current && !acting.current) { asked = Date.now(); await refresh(); }
      plan();
    }
    const onShow = () => { if (document.visibilityState === "visible") { touched = Date.now(); if (Date.now() - asked > 800) look(); } };
    const onTouch = () => { const idle = Date.now() - touched; touched = Date.now(); if (pace(idle) > 3000) look(); };
    plan();
    window.addEventListener("popstate", onPop); window.addEventListener("touchstart", onEdge, { passive: true }); window.addEventListener("pointerdown", onTouch, { passive: true });
    window.addEventListener("focus", onShow); window.addEventListener("online", onShow); window.addEventListener("pageshow", onShow);
    window.addEventListener("hashchange", onHash);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      gone = true; clearTimeout(wait); window.removeEventListener("hashchange", onHash);
      window.removeEventListener("popstate", onPop); window.removeEventListener("touchstart", onEdge); window.removeEventListener("pointerdown", onTouch);
      window.removeEventListener("focus", onShow); window.removeEventListener("online", onShow); window.removeEventListener("pageshow", onShow);
      document.removeEventListener("visibilitychange", onShow); };
  }, [refresh]);

  useLayoutEffect(glide, [state]);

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
    acting.current++; seq.current++; // an answer to an earlier "anything new?" mustn't show this too soon
    try {
      const r = await fetch(BASE + "/api/do", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && j.confirm && onConfirm) { onConfirm(j.error); return null; }
      if (!r.ok) { toast(j.error ?? "That didn't save. Try again."); if (r.status === 401) { now.current = null; keep(null); setOut(true); } if (r.status === 409) refresh(); return null; }
      if (until > Date.now()) await new Promise((ok) => setTimeout(ok, until - Date.now()));
      await refresh();
      return j as { ok: true; id?: string };
    } catch { toast("No connection. Check your internet and try again."); return null; }
    finally { acting.current--; }
  }, [refresh, toast]);
  const signOut = useCallback(async () => {
    const r = await fetch(BASE + "/api/session", { method: "DELETE" }).catch(() => null);
    if (!r?.ok) return toast("You're still signed in. Check your internet and try again.");
    seq.current++; // drops any refresh already on its way
    loaded.current = false; now.current = null; keep(null); setNews(null); location.replace("#/home"); setState(null); setOut(true);
  }, [toast]);

  const app = useMemo<App | null>(() => {
    if (!state) return null;
    const byId = new Map(state.people.map((p) => [p.id, p]));
    const person = (id: PersonId) => byId.get(id) ?? { id, name: "Unknown", upi: null, joined: false };
    const firstName = (id: PersonId) => person(id).name.split(" ")[0];
    return { state, me: state.me, view, cameBack, swiped, person, firstName, nameOf: (id) => (id === state.me ? "You" : person(id).name), run, refresh, go, back, toast, cheer, signOut };
  }, [state, view, cameBack, swiped, run, refresh, go, back, toast, cheer, signOut]);

  if (out) return <>{signedOut(() => { setOut(false); refresh(); })}</>;
  if (!app) return failed
    ? <main className="page"><div className="empty"><h3>Can't reach Splitright</h3><p className="soft">Check your internet connection.</p><button className="btn dark" onClick={refresh}>Try again</button></div></main>
    : <>{loading}</>;
  return <Ctx.Provider value={app}>{children}
    {msg && <div className="toast island" role="status" key={msg}><span>{msg}</span></div>}
    {news && !msg && view.name !== "expenseForm" && <button className="toast island news" role="status" key={news.key} onClick={() => { setNews(null); go(news.to); }}><Avatar id={news.by} size={30} /><span>{news.text}</span></button>}
    {cheered && <div className="cheer" role="status" key={cheered.key}><svg width="76" height="76" viewBox="0 0 76 76" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="38" cy="38" r="34" pathLength="100" /><path d="M24 39.500l9.500 9.500L53 28.500" pathLength="100" /></svg><b>{cheered.title}</b><span>{cheered.text}</span></div>}
  </Ctx.Provider>;
}
