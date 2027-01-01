"use client";
import { useState, type FormEvent } from "react";
import type { Person } from "@/lib/types";
import { useApp } from "../store";
import { Avatar, Header, Icon, Section, Sheet } from "../ui";

function PinInput({ label, value, onChange, auto }: { label: string; value: string; onChange(v: string): void; auto: string }) {
  return <label className="field"><span>{label}</span><input className="input" type="password" inputMode="numeric" maxLength={6} autoComplete={auto} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} /></label>;
}

export default function You() {
  const { state, me, person, run, toast, go, signOut } = useApp();
  const mine = person(me);
  const [upi, setUpi] = useState(mine.upi ?? "");
  const [current, setCurrent] = useState(""), [next, setNext] = useState(""), [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [target, setTarget] = useState<Person | null>(null);

  async function saveUpi(e: FormEvent) {
    e.preventDefault(); setBusy("upi");
    if (await run({ type: "setUpi", upi: upi.trim() })) toast(upi.trim() ? "UPI ID saved" : "UPI ID removed");
    setBusy("");
  }
  async function savePin(e: FormEvent) {
    e.preventDefault();
    if (next.length < 4) return setError("Use 4 to 6 digits.");
    if (next !== again) return setError("The new PINs don't match.");
    setError(""); setBusy("pin");
    if (await run({ type: "changePin", current, next })) { setCurrent(""); setNext(""); setAgain(""); toast("PIN changed"); }
    setBusy("");
  }
  async function reset() {
    if (!target) return;
    setBusy("reset");
    if (await run({ type: "resetPin", person: target.id })) { toast(`PIN reset for ${target.name}`); setTarget(null); }
    setBusy("");
  }

  return (
    <main className="page">
      <Header title={mine.name} back action={<Avatar id={me} size={44} />} />
      <button className="item" style={{ borderTop: "1px solid var(--line-strong)" }} onClick={() => go({ name: "insights" })}>
        <Icon name="chart" /><span className="grow"><span className="item-title" style={{ display: "block" }}>Insights</span><span className="item-sub">Your spending by month and category, and CSV export</span></span>
      </button>
      <Section title="UPI ID" dot="yellow">
        <form className="stack" style={{ paddingTop: 14 }} onSubmit={saveUpi}>
          <p className="soft">People who owe you can pay you straight from the settle up screen.</p>
          <label className="field"><span>Your UPI ID</span><input className="input" value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="name@bank" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={100} /></label>
          <button className="btn" disabled={busy === "upi" || upi.trim() === (mine.upi ?? "")}>Save UPI ID</button>
        </form>
      </Section>
      <Section title="Change PIN">
        <form className="stack" style={{ paddingTop: 14 }} onSubmit={savePin}>
          <PinInput label="Current PIN" value={current} onChange={setCurrent} auto="current-password" />
          <div className="two">
            <PinInput label="New PIN" value={next} onChange={setNext} auto="new-password" />
            <PinInput label="New PIN again" value={again} onChange={setAgain} auto="new-password" />
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn" disabled={busy === "pin" || !current || !next || !again}>Change PIN</button>
        </form>
      </Section>
      {state.isAdmin && (
        <Section title="Reset someone's PIN" dot="red">
          <p className="soft" style={{ padding: "14px 0 4px" }}>For anyone who forgot theirs. They pick a new PIN next time they sign in.</p>
          {state.people.filter((p) => p.joined && p.id !== me).map((p) => (
            <div className="item" key={p.id}><Avatar id={p.id} size={36} /><span className="grow item-title ellipsis">{p.name}</span><button className="btn sm" aria-label={`Reset PIN for ${p.name}`} onClick={() => setTarget(p)}>Reset PIN</button></div>
          ))}
          {!state.people.some((p) => p.joined && p.id !== me) && <p style={{ padding: "10px 0" }}>Nobody else has signed in yet.</p>}
        </Section>
      )}
      <button className="btn wide" style={{ marginTop: 36 }} onClick={signOut}>Sign out</button>
      {target && (
        <Sheet title="Reset PIN" onClose={() => setTarget(null)}>
          <p style={{ marginBottom: 20 }}>{target.name} will be signed out everywhere. Until they choose a new PIN, anyone with the team code could sign in as them, so tell them straight away.</p>
          <button className="btn danger wide" disabled={busy === "reset"} onClick={reset}>Reset PIN</button>
        </Sheet>
      )}
    </main>
  );
}
