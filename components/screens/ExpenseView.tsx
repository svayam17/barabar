"use client";
import { BASE } from "@/lib/base";
import { useState, type FormEvent } from "react";
import { categoryLabel, longDate, money } from "@/lib/format";
import { useApp } from "../store";
import { Avatar, Header, Money, Section, Sheet } from "../ui";

const MODE = { equal: "Split equally", exact: "Split by amounts", percent: "Split by percent", shares: "Split by shares", adjust: "Split equally with extras", items: "Split by item" };
const REPEAT = { none: "", weekly: "Repeats every week", monthly: "Repeats every month", yearly: "Repeats every year" };
export default function ExpenseView({ id }: { id: string }) {
  const { state, me, nameOf, firstName, go, run, back, toast } = useApp();
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false), [zoom, setZoom] = useState(false);
  const e = state.expenses.find((x) => x.id === id);
  if (!e) return <div className="page"><Header title="Expense" italic="not found." back /><p className="soft">It may have been removed, or you may not be part of it.</p></div>;
  const g = state.groups.find((x) => x.id === e.groupId), pay = e.kind === "settlement";
  const payers = Object.entries(e.payers).map(([p, v]) => [+p, v]), shares = Object.entries(e.shares).map(([p, v]) => [+p, v]);
  const newer = e.series && e.repeat === "none" ? state.expenses.find((x) => x.series === e.series && x.id !== e.id && x.repeat !== "none" && !x.deleted) : undefined;
  async function comment(ev: FormEvent) { ev.preventDefault(); if (!text.trim()) return; setBusy(true); if (await run({ type: "comment", expenseId: id, text: text.trim() })) setText(""); setBusy(false); }
  async function remove() { setBusy(true); const r = await run({ type: "deleteExpense", id }); setBusy(false); setAsk(false); if (r) { toast("Deleted. You can restore it from Activity."); back(); } }
  return (
    <div className="page">
      <Header title={pay ? `${nameOf(payers[0][0])} paid ${shares[0][0] === me ? "you" : firstName(shares[0][0])}` : e.description} back action={!pay && !e.deleted ? <button className="btn sm" onClick={() => go({ name: "expenseForm", id })}>Edit</button> : undefined} />
      {e.deleted && <div className="note bad row between" style={{ marginBottom: 16 }}>This was deleted.<button className="btn sm" onClick={async () => { if (await run({ type: "restoreExpense", id })) toast("Restored"); }}>Restore</button></div>}
      <p style={{ fontSize: 34, letterSpacing: "-0.02em" }}><Money amount={e.amount} currency={e.currency} /></p>
      <p className="soft" style={{ marginTop: 6 }}>{longDate(e.date)}{pay ? "" : `, ${categoryLabel(e.category).toLowerCase()}`}</p>
      {g && <button className="link" onClick={() => go({ name: "group", id: g.id })}>{g.name}</button>}
      {e.repeat !== "none" && <p className="soft">{REPEAT[e.repeat]}</p>}
      {newer && <button className="link" onClick={() => go({ name: "expense", id: newer.id })}>{REPEAT[newer.repeat]}, see the newest</button>}
      {e.notes && <p className="note" style={{ marginTop: 14, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{e.notes}</p>}
      {e.hasReceipt && <button onClick={() => setZoom(true)} style={{ marginTop: 16 }} aria-label="Open receipt"><img src={`${BASE}/api/receipt/${id}?v=${e.version}`} alt="Receipt" style={{ height: 120, borderRadius: 12, display: "block" }} /></button>}
      {!pay && <>
        <Section title="Paid" dot="red">{payers.map(([p, v]) => <div key={p} className="item" style={{ minHeight: 56 }}><Avatar id={p} size={34} /><span className="item-title grow">{nameOf(p)}</span><Money amount={v} currency={e.currency} /></div>)}</Section>
        <Section title={e.split ? MODE[e.split.mode] : "Split"}>{shares.map(([p, v]) => <div key={p} className="item" style={{ minHeight: 56 }}><Avatar id={p} size={34} /><span className="item-title grow">{nameOf(p)}</span><Money amount={v} currency={e.currency} /></div>)}
          {e.split?.mode === "items" && <div style={{ marginTop: 14 }}>{e.split.items.map((i, n) => <p key={n} className="small soft">{i.name || "Item"}, {money(i.amount, e.currency)}: {i.people.map((p) => p === me ? "you" : firstName(p)).join(", ")}</p>)}</div>}</Section></>}
      <Section title="Comments" dot="yellow">
        {e.comments.map((c) => <div key={c.id} style={{ padding: "12px 0", borderBottom: "1px solid var(--line)" }}><p className="small soft">{nameOf(c.by)}, {new Date(c.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</p><p style={{ overflowWrap: "anywhere" }}>{c.text}</p></div>)}
        {!e.deleted && <form className="row" style={{ marginTop: 14 }} onSubmit={comment}><input className="input grow" placeholder="Add a comment" aria-label="Add a comment" maxLength={500} value={text} onChange={(x) => setText(x.target.value)} /><button className="btn dark" disabled={busy || !text.trim()}>Post</button></form>}
      </Section>
      <p className="small soft" style={{ marginTop: 24 }}>Added by {nameOf(e.createdBy) === "You" ? "you" : nameOf(e.createdBy)}</p>
      {!e.deleted && <button className="btn danger wide" style={{ marginTop: 14 }} onClick={() => setAsk(true)}>{pay ? "Delete payment" : "Delete expense"}</button>}
      {ask && <Sheet title="Delete this?" onClose={() => setAsk(false)}><p className="soft" style={{ marginBottom: 18 }}>Everyone's balances change straight away{e.repeat !== "none" ? ", and it stops repeating" : ""}. You can restore it later from Activity.</p><button className="btn danger wide" disabled={busy} onClick={remove}>{pay ? "Delete payment" : "Delete expense"}</button></Sheet>}
      {zoom && <Sheet title="Receipt" onClose={() => setZoom(false)}><img src={`${BASE}/api/receipt/${id}?v=${e.version}`} alt="Receipt" style={{ width: "100%", borderRadius: 12 }} /></Sheet>}
    </div>
  );
}
