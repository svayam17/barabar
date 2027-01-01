"use client";
import { useMemo } from "react";
import { allDebts } from "@/lib/split";
import { money } from "@/lib/format";
import type { Currency } from "@/lib/types";
import { useApp } from "../store";
import { Avatar, Empty, ExpenseRow, Icon, Section } from "../ui";
import { GroupRow } from "./Groups";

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
  const groups = state.groups.filter((g) => !g.archived);
  const recent = state.expenses.filter((e) => !e.deleted).slice().sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 6);
  const line = (k: "owe" | "owed") => totals.slice(1).filter(([, v]) => v[k]).map(([c, v]) => <span key={c} className="small" style={{ display: "block" }}>{money(v[k], c)}</span>);
  return (
    <>
      <div className="sky"><Petals /><div className="page hero" style={{ position: "relative", paddingLeft: "var(--gut)", paddingRight: "var(--gut)" }}>
        <div className="row between"><span className="wordmark">Barabar.</span>
          <span className="row" style={{ gap: 4 }}><button className="icon-btn" style={{ justifyContent: "center" }} aria-label="Insights" onClick={() => go({ name: "insights" })}><Icon name="chart" /></button>
          <button className="icon-btn" style={{ justifyContent: "flex-end" }} aria-label={`Your account, ${firstName(me)}`} onClick={() => go({ name: "you" })}><Avatar id={me} size={38} /></button></span></div>
        <h1 className="hero-line">{net === 0 ? <>You're<em>all even.</em></> : <>{net > 0 ? "You're owed" : "You owe"}<em>{((m) => <><span className="cur">{m.match(/^\D+/)?.[0]}</span>{m.replace(/^\D+/, "")}</>)(money(Math.abs(net), cur))}</em></>}</h1>
      </div></div>
      <div className="page">
        <div className="split lift"><div><span className="small">You owe</span><span className="big">{money(main.owe, cur)}</span>{line("owe")}</div><div><span className="small">You're owed</span><span className="big">{money(main.owed, cur)}</span>{line("owed")}</div></div>
        <div className="two" style={{ marginTop: 16 }}><button className="btn dark" onClick={() => go({ name: "expenseForm" })}>Add expense</button><button className="btn" onClick={() => go({ name: "settle" })}>Settle up</button></div>
        <Section title="Groups" dot="yellow" action={<button className="link" onClick={() => go({ name: "groupForm" })}>New group</button>}>
          {groups.length ? groups.slice(0, 5).map((g) => <GroupRow key={g.id} g={g} />) : <Empty title="No groups yet" text="Make one for a trip, a flat or a project." />}
          {groups.length > 5 && <button className="link" onClick={() => go({ name: "groups" })}>See all {groups.length} groups</button>}
        </Section>
        <Section title="Recent">{recent.length ? recent.map((e) => <ExpenseRow key={e.id} e={e} showGroup />) : <Empty title="Nothing to split yet" text="Expenses you add or get added to show up here." />}</Section>
      </div>
    </>
  );
}
