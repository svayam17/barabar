"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { allDebts } from "@/lib/split";
import { money } from "@/lib/format";
import type { Currency } from "@/lib/types";
import { useApp } from "../store";
import { Dots, ExpenseRow, Icon, Section } from "../ui";
import { Roll } from "../motion";
import { GroupRow, tripFirst } from "./Groups";

const PETALS: [number, number, string][] = [[88, 20, "red"], [71, 33, "yellow"], [94, 47, "yellow"], [80, 62, "red"], [58, 17, "yellow"]];
export const Petals = () => <>{PETALS.map(([x, y, c], i) => <span key={i} className="p" aria-hidden="true" style={{ left: `${x}%`, top: `${y}%`, background: `var(--${c})`, transform: `rotate(${i * 37 - 25}deg) scale(${i % 2 ? 0.7 : 1})` }} />)}</>;

const NUDGE = "splitright-upi-later";
let greeted = false; // once each time the app is opened
export default function Home() {
  const { state, me, go } = useApp();
  const totals = useMemo(() => {
    const t = new Map<Currency, { owe: number; owed: number }>();
    for (const d of allDebts(state.expenses, state.groups)) {
      if (d.from !== me && d.to !== me) continue;
      const x = t.get(d.currency) ?? { owe: 0, owed: 0 };
      d.from === me ? (x.owe += d.amount) : (x.owed += d.amount);
      t.set(d.currency, x);
    }
    return [...t.entries()].sort(([a], [b]) => (a === "INR" ? -1 : b === "INR" ? 1 : a.localeCompare(b)));
  }, [state, me]);
  const [cur, main] = totals[0] ?? ["INR" as Currency, { owe: 0, owed: 0 }];
  const net = main.owed - main.owe;
  const recent = state.expenses.filter((e) => !e.deleted).slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 5);
  const groups = state.groups.filter((g) => !g.archived).sort(tripFirst);
  const both = totals.filter(([, v], n) => n > 0 || (v.owe && v.owed));
  const debts = totals.length > 0;
  const [hello, setHello] = useState(!greeted && net !== 0);
  useEffect(() => { greeted = true; const t = setTimeout(() => setHello(false), 260); return () => clearTimeout(t); }, []);
  const [asked, setAsked] = useState(true);
  useEffect(() => { try { setAsked(!!localStorage.getItem(NUDGE)); } catch { setAsked(false); } }, []);
  const hide = () => { setAsked(true); try { localStorage.setItem(NUDGE, "1"); } catch { /* private browsing */ } };
  const noUpi = !asked && !state.people.find((p) => p.id === me)?.upi;
  return (
    <div className="page">
      <header className="head"><div className="head-bar"><span><span className="wordmark">Splitright.</span></span><Dots /></div></header>
      <h1 className="total" style={{ "--n": money(Math.abs(net), cur).length } as CSSProperties}><Roll className={net > 0 ? "owed" : net < 0 ? "owe" : ""} value={money(hello ? 0 : Math.abs(net), cur)} /><span className="total-sub">{net > 0 ? "you're owed" : net < 0 ? "you owe" : debts ? "you come out even" : "you're all even"}</span></h1>
      {both.map(([c, v]) => <p key={c} className="small soft" style={{ marginTop: 6 }}>{[v.owe ? `You owe ${money(v.owe, c)}` : "", v.owed ? `you're owed ${money(v.owed, c)}` : ""].filter(Boolean).join(", ").replace(/^y/, "Y")}</p>)}
      {debts && <button className="btn dark pill" style={{ marginTop: 20 }} onClick={() => go({ name: "settle" })}>Settle up</button>}
      {noUpi && <div className="upi" style={{ marginTop: 24 }}><span className="grow">Add your UPI ID so friends can pay you</span><button className="btn sm dark" onClick={() => go({ name: "you" })}>Add</button><button className="icon-btn" style={{ minWidth: 32, justifyContent: "center" }} aria-label="Hide this" onClick={hide}><Icon name="close" size={18} /></button></div>}
      {groups.length > 0 && <Section title={groups.length > 1 ? "Your groups" : "Your group"} dot="yellow" action={<button className="link" onClick={() => go({ name: "groups" })}>{groups.length > 3 ? `See all ${groups.length}` : "All groups"}</button>}>{groups.slice(0, 3).map((g) => <GroupRow key={g.id} g={g} />)}</Section>}
      {recent.length ? <Section title="Recent" action={<button className="link" onClick={() => go({ name: "activity" })}>Activity</button>}>{recent.map((e) => <ExpenseRow key={e.id} e={e} showGroup={groups.length > 1} />)}</Section>
        : <div className="quiet"><p className="item-title">Nothing to split yet.</p><p className="soft">Swipe up and type something like “1200 dinner”.</p></div>}
    </div>
  );
}
