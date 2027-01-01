"use client";
import { BASE } from "@/lib/base";
import { useEffect, useState, type FormEvent } from "react";
import type { Session, State } from "@/lib/types";
import { SoconnLogo } from "../SoconnLogo";
import { SKY, Tint } from "../Tint";
import { Petals } from "./Home";

const SETUP: Record<string, string> = {
  DATABASE_URL: "A database. Open Storage, create a Neon database and connect it to this project.",
  TEAM_CODE: "A team code. Open Settings, then Environment Variables, and add TEAM_CODE with at least 6 characters.",
};
export default function Login({ onIn }: { onIn: () => void }) {
  const [s, setS] = useState<Session | null>(null);
  const [value, setValue] = useState(""), [again, setAgain] = useState(""), [who, setWho] = useState<number | null>(null);
  const [q, setQ] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = () => { setError(""); setS(null); fetch(BASE + "/api/session", { cache: "no-store" }).then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) { setError(j.error ?? "The app isn't answering. Try again in a moment."); return null; } return j as Session; }).then((x) => x && (x.step === "in" ? onIn() : setS(x))).catch(() => setError("No connection. Check your internet and try again.")); };
  useEffect(load, []); // eslint-disable-line
  const chosen = s?.step === "person" ? s.people.find((p) => p.id === who) : undefined;

  // Signed in. Anyone without a UPI ID is offered the chance to add one; they can skip it.
  const [upi, setUpi] = useState<string | null>(null);
  async function askUpi() {
    const st: State | null = await fetch(BASE + "/api/state", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (st && !st.people.find((p) => p.id === st.me)?.upi) setUpi(""); else onIn();
  }
  async function saveUpi(e: FormEvent) {
    e.preventDefault();
    if (!upi?.trim()) return setError("Type your UPI ID, or tap Skip for now.");
    setBusy(true); setError("");
    try {
      const r = await fetch(BASE + "/api/do", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "setUpi", upi: upi.trim() }) });
      if (r.ok) return onIn();
      setError((await r.json().catch(() => ({}))).error ?? "That didn't save. Try again, or skip it for now.");
    } catch { setError("No connection. Try again, or skip it for now."); }
    setBusy(false);
  }
  async function send(body: object) {
    setBusy(true); setError("");
    try {
      const r = await fetch(BASE + "/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (r.status === 401) { setS({ step: "code" }); setWho(null); setValue(""); setAgain(""); setError("That took a while. Enter the team code again."); }
      else if (!r.ok) setError(j.error ?? "That didn't work. Try again.");
      else if (j.step === "in") await askUpi();
      else { setS(j); setValue(""); }
    } catch { setError("No connection. Check your internet and try again."); }
    setBusy(false);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (s?.step === "code") return send({ code: value });
    if (!/^\d{4,6}$/.test(value)) return setError("Use 4 to 6 digits.");
    if (chosen && !chosen.joined && value !== again) return setError("The two PINs don't match.");
    send({ person: who, pin: value });
  }
  const pick = (id: number | null) => { setWho(id); setValue(""); setAgain(""); setError(""); };
  return (
    <main className="sky" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      <Tint top={SKY} bottom="#9cc0f5" />
      <Petals />
      <div className="page" style={{ width: "100%", flex: 1, display: "flex", flexDirection: "column", position: "relative", paddingTop: "calc(24px + env(safe-area-inset-top))", paddingBottom: 24 }}>
        <span className="wordmark">Splitright.</span>
        <h1 className="hero-line" style={{ marginTop: "9vh", marginBottom: 32 }}>Split it.<em>Settle it.</em></h1>
        <div style={{ background: "var(--paper)", color: "var(--ink)", borderRadius: 18, padding: 20, marginTop: "auto" }}>
          {!s && (error ? <div className="stack"><p className="error">{error}</p><button className="btn dark" onClick={load}>Try again</button></div> : <p className="soft">Loading</p>)}
          {s?.step === "setup" && <div className="stack"><h2 className="serif" style={{ fontSize: 28, lineHeight: 1.1 }}>Almost ready</h2><p>Add this in your Vercel project, then redeploy:</p>{s.missing.map((m) => <p key={m} className="note">{SETUP[m] ?? m}</p>)}<button className="btn dark" onClick={load}>Check again</button></div>}
          {s?.step === "code" && <form className="stack" onSubmit={submit}>
            <label className="field"><span>Team code</span><input className="input" type="password" autoComplete="off" autoCapitalize="none" value={value} onChange={(e) => setValue(e.target.value)} required /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn primary wide" disabled={busy || !value}>Continue</button>
          </form>}
          {upi === null && s?.step === "person" && !chosen && <div className="stack">
            <h2 className="serif" style={{ fontSize: 28, lineHeight: 1.1 }}>Who are you?</h2>
            <input className="input" type="search" placeholder="Search names" aria-label="Search names" value={q} onChange={(e) => setQ(e.target.value)} />
            <div style={{ maxHeight: "38dvh", overflow: "auto" }}>{s.people.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).map((p) => <button key={p.id} className="item" style={{ minHeight: 52, padding: "10px 0" }} onClick={() => pick(p.id)}><span className="item-title grow">{p.name}</span>{!p.joined && <span className="small soft">new</span>}</button>)}</div>
          </div>}
          {upi !== null && <form className="stack" onSubmit={saveUpi}>
            <h2 className="serif" style={{ fontSize: 28, lineHeight: 1.1 }}>Add your UPI ID</h2>
            <p className="soft">Friends see it when they owe you, so they can pay you in a few taps. It's optional.</p>
            <label className="field"><span>UPI ID</span><input className="input" value={upi} autoFocus inputMode="email" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} placeholder="name@bank" onChange={(e) => setUpi(e.target.value)} /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn primary wide" disabled={busy}>Save and continue</button>
            <button type="button" className="link" style={{ justifyContent: "center" }} onClick={onIn}>Skip for now</button>
          </form>}
          {upi === null && chosen && <form className="stack" onSubmit={submit}>
            <h2 className="serif" style={{ fontSize: 28, lineHeight: 1.1 }}>{chosen.name}</h2>
            {!chosen.joined && <p className="soft">Pick a PIN that only you know. You'll use it to sign in.</p>}
            <label className="field"><span>{chosen.joined ? "Your PIN" : "New PIN, 4 to 6 digits"}</span><input className="input" type="password" inputMode="numeric" autoFocus autoComplete={chosen.joined ? "current-password" : "new-password"} maxLength={6} value={value} onChange={(e) => setValue(e.target.value)} /></label>
            {!chosen.joined && <label className="field"><span>Same PIN again</span><input className="input" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={again} onChange={(e) => setAgain(e.target.value)} /></label>}
            {error && <p className="error" role="alert">{error}</p>}
            <button className="btn primary wide" disabled={busy}>{chosen.joined ? "Sign in" : "Create PIN and sign in"}</button>
            <button type="button" className="link" onClick={() => pick(null)}>That's not me</button>
          </form>}
        </div>
        <footer className="foot" style={{ margin: "20px 0 0", color: "#0d2f8a" }}><span>Made by</span><SoconnLogo height={14} /></footer>
      </div>
    </main>
  );
}
