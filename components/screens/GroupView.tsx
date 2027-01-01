"use client";
import { BASE } from "@/lib/base";
import { useEffect, useMemo, useState, useLayoutEffect } from "react";
import { allDebts, netsOf } from "@/lib/split";
import { CATEGORIES, categoryLabel, money } from "@/lib/format";
import type { Currency } from "@/lib/types";
import { glide, remember } from "../glide";
import { useApp } from "../store";
import { Roll } from "../motion";
import { Avatar, Big, Empty, ExpenseRow, dayLabel, Header, Money, Section } from "../ui";
import { myNets } from "./Groups";

type Tab = "expenses" | "balances" | "totals";
/** What each group was showing, for when you come back to it. */
const kept = new Map<string, { tab: Tab; q: string; cat: string; whole: boolean }>();
export default function GroupView({ id }: { id: string }) {
  const { state, me, go, nameOf, firstName, run, toast, cameBack } = useApp();
  const was = cameBack ? kept.get(id) : undefined;
  const [tab, setTab] = useState<Tab>(was?.tab ?? "expenses"), [moved, setMoved] = useState(false);
  useLayoutEffect(glide);
  const [q, setQ] = useState(was?.q ?? ""), [cat, setCat] = useState(was?.cat ?? "");
  const [whole, setWhole] = useState(was?.whole ?? false); // false: only what you paid for or share
  useEffect(() => { kept.set(id, { tab, q, cat, whole }); }, [id, tab, q, cat, whole]);
  const g = state.groups.find((x) => x.id === id);
  const list = useMemo(() => state.expenses.filter((e) => e.groupId === id && !e.deleted).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)), [state, id]);
  const debts = useMemo(() => allDebts(list, state.groups), [list, state.groups]);
  if (!g) return <div className="page"><Header title="Group" italic="not found." back /><p className="soft">You may no longer be in it.</p></div>;
  const nets = myNets(state.expenses, id, me);
  const currencies = [...new Set(list.map((e) => e.currency))];
  const yours = list.filter((e) => e.payers[me] || e.shares[me]);
  const shown = (whole ? list : yours).filter((e) => (!cat || (e.kind === "expense" && e.category === cat)) && (!q || `${e.description} ${e.notes} ${Object.keys({ ...e.payers, ...e.shares }).map((p) => nameOf(+p)).join(" ")}`.toLowerCase().includes(q.toLowerCase())));
  const spend = (c: Currency) => list.filter((e) => e.kind === "expense" && e.currency === c);
  const share = async () => {
    const text = `${g.name} on Splitright\n${debts.length ? debts.map((d) => `${nameOf(d.from) === "You" ? firstName(me) : firstName(d.from)} pays ${firstName(d.to)} ${money(d.amount, d.currency)}`).join("\n") : "Everyone is even."}\n${location.origin}${BASE}`;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast("Balances copied"); } } catch { /* closed the share sheet */ }
  };
  return (
    <div className="page">
      <Header title={g.name} back action={<button className="btn sm" onClick={() => go({ name: "groupForm", id })}>Edit group</button>} />
      <div className="row between" style={{ marginBottom: 18, flexWrap: "wrap" }}>
        <div>{nets.length ? nets.map(([c, v]) => <p key={c}>{v > 0 ? "You're owed " : "You owe "}<Money amount={v} currency={c} tone="auto" /></p>) : <p className="soft">You're even here</p>}</div>
        <span className="row fan" style={{ gap: 0 }}>{g.members.slice(0, 5).map((m, i) => <span key={m} style={{ marginLeft: i ? -8 : 0, borderRadius: "50%", border: "2px solid var(--paper)" }}><Avatar id={m} size={30} /></span>)}{g.members.length > 5 && <span className="small soft" style={{ marginLeft: 6 }}>+{g.members.length - 5}</span>}</span>
      </div>
      {g.archived && <p className="note" style={{ marginBottom: 16 }}>This group is archived. <button className="link" style={{ minHeight: 0 }} onClick={() => run({ type: "archiveGroup", id, archived: false })}>Bring it back</button></p>}
      <button className="btn dark pill" onClick={() => go({ name: "settle", groupId: id })}>Settle up</button>
      <div className="wrap" role="group" aria-label="View" style={{ marginTop: 20 }}>{(["expenses", "balances", "totals"] as const).map((t) => <button key={t} className="chip" aria-pressed={tab === t} onClick={() => { setTab(t); setMoved(true); }}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
      <div key={tab} className={moved ? "swap" : undefined}>
      {tab === "expenses" && <>
        {list.length > 0 && <div className="seg" data-right={whole} role="group" aria-label="Which expenses"><button aria-pressed={!whole} onClick={() => { remember(); setWhole(false); }}>Your expenses <span className="num">{yours.length}</span></button><button aria-pressed={whole} onClick={() => { remember(); setWhole(true); }}>All expenses <span className="num">{list.length}</span></button></div>}
        {list.length > 4 && <div className="two" style={{ marginTop: 16 }}><input className="input" type="search" placeholder="Search" aria-label="Search expenses" value={q} onChange={(e) => { remember(); setQ(e.target.value); }} /><select className="input" aria-label="Category" value={cat} onChange={(e) => { remember(); setCat(e.target.value); }}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>}
        {!list.length && <Empty title="No expenses yet" text="Swipe up to add the first one. Everyone in the group sees it." />}
        {list.length > 0 && !shown.length && (!whole && !q && !cat ? <Empty title="None of these include you" text="You're not part of any expense here yet." action={<button className="btn" onClick={() => setWhole(true)}>See all expenses</button>} /> : <Empty title="Nothing matches" text="Try another word or category." action={whole ? undefined : <button className="btn" onClick={() => setWhole(true)}>Look in all expenses</button>} />)}
        {[...new Set(shown.map((e) => e.date))].map((day) => { const list = shown.filter((e) => e.date === day), spent = list.filter((e) => e.kind === "expense" && e.currency === g.currency).reduce((t, e) => t + e.amount, 0);
          return <Section key={day} title={dayLabel(day, state.today)} action={spent > 0 && <span className="soft num"><Roll value={money(spent, g.currency)} /></span>}>{list.map((e) => <ExpenseRow key={e.id} e={e} showDate={false} />)}</Section>; })}
      </>}
      {tab === "balances" && <>
        <Section title="Who pays whom" dot="red" action={debts.length > 0 && <button className="link" onClick={share}>Share</button>}>
          {!debts.length && <Empty title="Everyone is even" />}
          {debts.map((d, i) => <div key={i} className="item"><Avatar id={d.from} size={34} /><span className="grow"><span className="item-title" style={{ display: "block" }}>{nameOf(d.from)} {d.from === me ? "pay" : "pays"} {d.to === me ? "you" : firstName(d.to)}</span><Money amount={d.amount} currency={d.currency} tone={d.to === me ? "owed" : d.from === me ? "owe" : undefined} /></span><button className="btn sm" onClick={() => go({ name: "settle", groupId: id, from: d.from, to: d.to, amount: d.amount, currency: d.currency })}>Settle</button></div>)}
          {debts.length > 0 && <p className="small soft" style={{ marginTop: 12 }}>{g.simplify ? "Simplified to fewer payments. Nobody's total changes." : "Showing every original debt. Turn on simplify in Edit group for fewer payments."}</p>}
        </Section>
        {currencies.map((c) => { const n = netsOf(list.filter((e) => e.currency === c)); return <Section key={c} title={currencies.length > 1 ? `Everyone, ${c}` : "Everyone"}>{g.members.map((m) => <button key={m} className="item" style={{ minHeight: 56, padding: "10px 0" }} disabled={m === me} onClick={() => go({ name: "person", id: m })}><Avatar id={m} size={34} /><span className="item-title grow">{nameOf(m)}</span><span className="right"><span className="small soft">{!n[m] ? "even" : n[m] > 0 ? "gets back " : "owes "}</span>{!!n[m] && <Money amount={n[m]} currency={c} tone="auto" />}</span></button>)}</Section>; })}
      </>}
      {tab === "totals" && (currencies.some((c) => spend(c).length) ? currencies.filter((c) => spend(c).length).map((c) => {
        const s = spend(c), all = s.reduce((t, e) => t + e.amount, 0), byCat = new Map<string, number>();
        s.forEach((e) => byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.amount));
        const everyone = [...new Set([...g.members, ...s.flatMap((e) => [...Object.keys(e.payers), ...Object.keys(e.shares)].map(Number))])]; // people who have since left count too
        return <div key={c}>
          <div className="split" style={{ marginTop: 20 }}><div><span className="small">Group spent</span><Big>{money(all, c)}</Big></div><div><span className="small">Your share</span><Big>{money(s.reduce((t, e) => t + (e.shares[me] ?? 0), 0), c)}</Big></div></div>
          <Section title="Paid and share" dot="yellow">{everyone.map((m) => <div key={m} className="item" style={{ minHeight: 56 }}><span className="item-title grow">{nameOf(m)}</span><span className="right small soft num">paid {money(s.reduce((t, e) => t + (e.payers[m] ?? 0), 0), c)}<br />share {money(s.reduce((t, e) => t + (e.shares[m] ?? 0), 0), c)}</span></div>)}</Section>
          <Section title="By category" dot="red">{[...byCat].sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}><div className="row between"><span>{categoryLabel(k as never)}</span><Money amount={v} currency={c} /></div><div aria-hidden="true" className="grow-bar" style={{ height: 6, marginTop: 8, borderRadius: 3, background: "var(--blue)", width: `${Math.max(2, (v / all) * 100)}%` }} /></div>)}</Section>
        </div>;
      }) : <Empty title="Nothing spent yet" text="Totals appear after the first expense." />)}
      </div>
    </div>
  );
}
