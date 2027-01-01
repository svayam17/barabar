"use client";
import { useState } from "react";
import { money } from "@/lib/format";
import { debtParts, type ContextDebt } from "@/lib/split";
import { useApp } from "./store";
import { Section, dayLabel } from "./ui";

/** A short hint for lists: "Dinner, Cab and 3 more". */
export function useCovers() {
  const { state } = useApp();
  return (d: ContextDebt) => {
    const names = debtParts(state.expenses, state.groups, d).parts.filter((p) => p.amount > 0).reverse().map((p) => (p.expense.kind === "settlement" ? "a payment" : p.expense.description));
    return names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(" and ");
  };
}
/** Exactly which expenses a payment settles, adding up to what's owed. */
export default function Covers({ d }: { d: ContextDebt }) {
  const { state, me, go, firstName } = useApp();
  const [all, setAll] = useState(false);
  const { parts, total, simplified } = debtParts(state.expenses, state.groups, d);
  if (!parts.length) return null;
  const you = d.from === me, who = you ? "You" : firstName(d.from), to = d.to === me ? "you" : firstName(d.to);
  const list = [...parts].reverse(), shown = all || list.length <= 4 ? list : list.slice(0, 3);
  const others = total - d.amount;
  return (
    <Section title={you ? "What you're settling" : `What ${who} is settling`} dot="yellow">
      {shown.map(({ expense: e, amount }) => {
        const payers = Object.keys(e.payers).map(Number), paid = payers.length > 1 ? `${payers.length} people paid` : `${payers[0] === me ? "You" : firstName(payers[0])} paid`;
        return (
          <button key={e.id} className="item" style={{ minHeight: 58, padding: "10px 0" }} onClick={() => go({ name: "expense", id: e.id })}>
            <span className="grow"><span className="item-title" style={{ display: "block", overflowWrap: "anywhere" }}>{e.kind === "settlement" ? "Payment" : e.description}</span>
              <span className="item-sub" style={{ display: "block" }}>{paid} {money(e.amount, e.currency)}, {dayLabel(e.date, state.today)}</span></span>
            <span className="right"><span className="amount">{amount < 0 ? "− " : ""}{money(Math.abs(amount), d.currency)}</span><span className="small soft" style={{ display: "block" }}>{amount > 0 ? (you ? "your share" : "share") : e.kind === "settlement" ? "already paid" : you ? "you're owed" : "is owed"}</span></span>
          </button>
        );
      })}
      {shown.length < list.length && <button className="link" onClick={() => setAll(true)}>Show all {list.length}</button>}
      <div className="row between" style={{ padding: "14px 0 0" }}><b style={{ fontWeight: 600 }}>{you ? "You owe" : `${who} owes`}</b><span className="amount">{money(total, d.currency)}</span></div>
      {others > 0 && <div className="row between soft" style={{ paddingTop: 6 }}><span>{money(d.amount, d.currency)} of it goes to {to}</span><span className="num">{money(others, d.currency)} to others</span></div>}
      {simplified && <p className="small soft" style={{ marginTop: 10 }}>Debts here are simplified, so {you ? "you pay" : `${who} pays`} {to} even for things someone else paid for. Nobody&apos;s total changes.</p>}
    </Section>
  );
}
