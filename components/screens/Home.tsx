"use client";
import { useMemo } from "react";
import { allDebts } from "@/lib/split";
import { money } from "@/lib/format";
import type { Currency } from "@/lib/types";
import { useApp } from "../store";
import { Avatar, Empty, ExpenseRow, Section, holdKeyboard } from "../ui";
import { GroupRow, tripFirst } from "./Groups";

const PETALS: [number, number, string][] = [[88, 20, "red"], [71, 33, "yellow"], [94, 47, "yellow"], [80, 62, "red"], [58, 17, "yellow"]];
export const Petals = () => <>{PETALS.map(([x, y, c], i) => <span key={i} className="p" aria-hidden="true" style={{ left: `${x}%`, top: `${y}%`, background: `var(--${c})`, transform: `rotate(${i * 37 - 25}deg) scale(${i % 2 ? 0.7 : 1})` }} />)}</>;

export default function Home() {
  const { state, me, go, firstName } = useApp();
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
  return (
    <>
      <div className="sky"><Petals /><div className="page hero" style={{ position: "relative", paddingLeft: "var(--gut)", paddingRight: "var(--gut)" }}>
        <div className="row between"><span className="wordmark">Barabar.</span>
          <button className="icon-btn" style={{ justifyContent: "flex-end" }} aria-label={`Your account, ${firstName(me)}`} onClick={() => go({ name: "you" })}><Avatar id={me} size={38} /></button></div>
        <h1 className="hero-line">{net === 0 ? <>You're<em>all even.</em></> : <>{net > 0 ? "You're owed" : "You owe"}<em>{((m) => <><span className="cur">{m.match(/^\D+/)?.[0]}</span>{m.replace(/^\D+/, "")}</>)(money(Math.abs(net), cur))}</em></>}</h1>
        {both.map(([c, v]) => <p key={c} className="small" style={{ marginTop: 10 }}>{[v.owe ? `You owe ${money(v.owe, c)}` : "", v.owed ? `you're owed ${money(v.owed, c)}` : ""].filter(Boolean).join(", ").replace(/^y/, "Y")}</p>)}
      </div></div>
      <div className="page">
        <div className="split act lift"><button onClick={() => { holdKeyboard(); go({ name: "expenseForm" }); }}><b>Add expense</b></button><button onClick={() => go({ name: "settle" })}><b>Settle up</b></button></div>
        {groups.length > 0 && <Section title={groups.length > 1 ? "Your groups" : "Your group"} dot="yellow">{groups.slice(0, 3).map((g) => <GroupRow key={g.id} g={g} />)}{groups.length > 3 && <button className="link" onClick={() => go({ name: "groups" })}>See all {groups.length}</button>}</Section>}
        <Section title="Recent">{recent.length ? recent.map((e) => <ExpenseRow key={e.id} e={e} showGroup={groups.length > 1} />) : <Empty title="Nothing to split yet" text="Tap Add expense to start." />}</Section>
      </div>
    </>
  );
}
