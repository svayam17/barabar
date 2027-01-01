"use client";
import { useMemo, useState } from "react";
import type { Currency, Expense } from "@/lib/types";
import { categoryLabel, money, monthLabel } from "@/lib/format";
import { useApp } from "../store";
import { Big, Empty, Header, Section } from "../ui";
import css from "./b.module.css";

const sum = (list: Expense[], pick: (e: Expense) => number) => list.reduce((s, e) => s + pick(e), 0);
function monthsBack(from: string, n: number): string[] {
  const [y, m] = from.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
}
function Bars({ rows, currency }: { rows: { key: string; label: string; value: number }[]; currency: Currency }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={css.bars}>
      {rows.map((r) => (
        <li key={r.key}>
          <span className="row between"><span className="ellipsis">{r.label}</span><span className="amount">{money(r.value, currency)}</span></span>
          <span className={css.track} aria-hidden="true"><span className={css.bar} style={{ width: `${r.value ? Math.max(1.5, (r.value / max) * 100) : 0}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

const cell = (v: string | number) => {
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheets running it as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export default function Insights() {
  const { state, me, person, toast } = useApp();
  const live = useMemo(() => state.expenses.filter((e) => e.kind === "expense" && !e.deleted), [state.expenses]);
  const mine = useMemo(() => live.filter((e) => e.shares[me] || e.payers[me]), [live, me]);
  const currencies = useMemo(() => {
    const count = new Map<Currency, number>();
    for (const e of mine) count.set(e.currency, (count.get(e.currency) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  }, [mine]);
  const [picked, setPicked] = useState<Currency | null>(null);
  const [month, setMonth] = useState(state.today.slice(0, 7)); // "" = all time
  const [group, setGroup] = useState("all");
  const currency = picked && currencies.includes(picked) ? picked : currencies[0] ?? "INR";

  const base = mine.filter((e) => e.currency === currency && (group === "all" || (e.groupId ?? "none") === group));
  const inMonth = base.filter((e) => e.date.startsWith(month));
  const myShare = (e: Expense) => e.shares[me] ?? 0;
  const spent = sum(inMonth, myShare), paid = sum(inMonth, (e) => e.payers[me] ?? 0);

  const cats = new Map<string, number>(), withWho = new Map<number, number>();
  for (const e of inMonth) {
    if (!myShare(e)) continue;
    cats.set(e.category, (cats.get(e.category) ?? 0) + myShare(e));
    for (const p of Object.keys(e.shares).map(Number)) if (p !== me) withWho.set(p, (withWho.get(p) ?? 0) + 1);
  }
  const catRows = [...cats].sort((a, b) => b[1] - a[1]).map(([k, value]) => ({ key: k, label: categoryLabel(k as Expense["category"]), value }));
  const thisMonth = state.today.slice(0, 7);
  const monthRows = monthsBack(month || thisMonth, 6).reverse().map((m) => ({ key: m, label: monthLabel(m), value: sum(base.filter((e) => e.date.startsWith(m)), myShare) }));
  const top = [...withWho].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 5);
  const options = [...new Set([...monthsBack(thisMonth, 12), ...mine.map((e) => e.date.slice(0, 7))])].sort().reverse();

  function exportCsv() {
    const all = state.expenses.filter((e) => !e.deleted).sort((a, b) => b.date.localeCompare(a.date));
    const names = (a: Record<number, number>) => Object.entries(a).map(([p, v]) => `${person(+p).name} ${(v / 100).toFixed(2)}`).join("; ");
    const head = ["Date", "Type", "Description", "Category", "Group", "Currency", "Amount", "Paid by", "Paid with", "Split between", "You paid", "Your share", "Notes"];
    const rows = all.map((e) => {
      const pay = e.kind === "settlement";
      return [e.date, pay ? "Payment" : "Expense", e.description, pay ? "" : categoryLabel(e.category), state.groups.find((g) => g.id === e.groupId)?.name ?? "", e.currency,
        (e.amount / 100).toFixed(2), names(e.payers), e.via === "upi" ? "UPI" : e.via === "cash" ? "Cash" : "", names(e.shares), ((e.payers[me] ?? 0) / 100).toFixed(2), ((e.shares[me] ?? 0) / 100).toFixed(2), e.notes];
    });
    const url = URL.createObjectURL(new Blob(["\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `splitright-${state.today}.csv` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast("Exported");
  }

  return (
    <main className="page">
      <Header title="Where it" italic="went." back />
      <div className="stack">
        <div className="two">
          <label className="field"><span>Month</span>
            <select className="input" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">All time</option>{options.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select></label>
          <label className="field"><span>Group</span>
            <select className="input" value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="all">Everything</option><option value="none">Outside groups</option>{state.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select></label>
        </div>
        {currencies.length > 1 && <div className="wrap" role="group" aria-label="Currency">{currencies.map((c) => <button key={c} className="chip" aria-pressed={c === currency} onClick={() => setPicked(c)}>{c}</button>)}</div>}
        <div className="split" style={{ marginTop: 8 }}>
          <div><span className="small">Your share</span><Big>{money(spent, currency)}</Big></div>
          <div><span className="small">You paid</span><Big>{money(paid, currency)}</Big></div>
        </div>
        {paid !== spent && <p className="soft small">{paid > spent ? `You paid ${money(paid - spent, currency)} more than your share.` : `Others covered ${money(spent - paid, currency)} for you.`}</p>}
      </div>
      <Section title="By category">
        {catRows.length ? <Bars rows={catRows} currency={currency} /> : <Empty title="No spending here" text="Try another month or group." />}
      </Section>
      <Section title={month && month !== thisMonth ? `Six months to ${monthLabel(month)}` : "Last six months"} dot="yellow"><Bars rows={monthRows} currency={currency} /></Section>
      {top.length > 0 && (
        <Section title="Who you split with most" dot="red">
          {top.map(([p, n]) => <div className="item" key={p} style={{ minHeight: 52 }}><span className="grow item-title">{person(p).name}</span><span className="soft">{n} {n === 1 ? "expense" : "expenses"}</span></div>)}
        </Section>
      )}
      <Section title="Export" dot="black">
        <p className="soft" style={{ margin: "14px 0" }}>Download every expense and payment you can see as a spreadsheet file.</p>
        <button className="btn" onClick={exportCsv}>Export CSV</button>
      </Section>
    </main>
  );
}
