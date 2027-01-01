"use client";
import { useMemo, useState } from "react";
import { allDebts, type ContextDebt } from "@/lib/split";
import { CURRENCIES, money, parseMoney, plain } from "@/lib/format";
import type { Currency } from "@/lib/types";
import Covers, { useCovers } from "../Covers";
import PayTo from "../PayTo";
import { useApp, useSendKey } from "../store";
import { Avatar, Empty, Header, Money, Section, Sheet } from "../ui";

interface Props { groupId?: string; person?: number; from?: number; to?: number; amount?: number; currency?: Currency }
export default function Settle(p: Props) {
  const { state, me, nameOf, firstName, person, go, back } = useApp();
  const debts = useMemo(() => allDebts(state.expenses, state.groups).filter((d) => (p.groupId ? d.groupId === p.groupId : d.from === me || d.to === me) && (!p.person || d.from === p.person || d.to === p.person)), [state, me, p.groupId, p.person]);
  const [manual, setManual] = useState(false), covers = useCovers();
  if ((p.from && p.to) || manual) return <Pay key={`${p.from}-${p.to}-${p.amount}`} {...p} onCancel={manual ? () => setManual(false) : back} />;
  const mine = debts.filter((d) => d.from === me || d.to === me), rest = debts.filter((d) => d.from !== me && d.to !== me);
  const row = (d: ContextDebt, i: number) => <button key={i} className="item" onClick={() => go({ name: "settle", from: d.from, to: d.to, amount: d.amount, currency: d.currency, groupId: d.groupId ?? undefined })}><Avatar id={d.from === me ? d.to : d.from} size={38} /><span className="grow"><span className="item-title" style={{ display: "block" }}>{d.from === me ? `You owe ${nameOf(d.to)}` : d.to === me ? `${nameOf(d.from)} owes you` : `${nameOf(d.from)} owes ${firstName(d.to)}`}</span><span className="item-note">{covers(d)}</span><span className="item-sub">{state.groups.find((g) => g.id === d.groupId)?.name ?? "No group"}</span>{d.from === me && d.currency === "INR" && person(d.to).upi && <span className="item-sub" style={{ display: "block", overflowWrap: "anywhere" }}>{person(d.to).upi}</span>}</span><Money amount={d.amount} currency={d.currency} tone={d.from === me ? "owe" : d.to === me ? "owed" : undefined} /></button>;
  return <div className="page"><Header title="Settle" italic="up." back />
    {!debts.length && <Empty title="All even" text="There's nothing to settle right now." />}
    {mine.length > 0 && <Section title="With you" dot="red">{mine.map(row)}</Section>}
    {rest.length > 0 && <Section title="Between others">{rest.map(row)}</Section>}
    <button className="btn wide" style={{ marginTop: 24 }} onClick={() => setManual(true)}>Record a different payment</button></div>;
}
function Pay({ groupId, person, from: f0, to: t0, amount, currency: c0, onCancel }: Props & { onCancel: () => void }) {
  const { state, me, nameOf, firstName, person: who, run, toast, cheer, go } = useApp();
  const group = state.groups.find((g) => g.id === groupId);
  const ids = group ? group.members : state.people.map((p) => p.id);
  const [from, setFrom] = useState(f0 ?? me), [to, setTo] = useState(t0 ?? person ?? ids.find((i) => i !== me)!);
  const [amt, setAmt] = useState(amount ? plain(amount) : ""), [currency, setCurrency] = useState<Currency>(c0 ?? group?.currency ?? "INR");
  const [date, setDate] = useState(state.today), [notes, setNotes] = useState(""), [busy, setBusy] = useState(false), [twice, setTwice] = useState("");
  const send = useSendKey();
  const value = parseMoney(amt) ?? 0, upi = who(to).upi;
  async function save(sure = false) {
    if (busy) return;
    if (!value) return toast("Enter an amount above zero.");
    if (from === to) return toast("Choose two different people.");
    setBusy(true);
    const pay = { payments: [{ from, to, amount: value, currency, groupId: groupId ?? null }], date, notes: notes.trim() };
    const r = await run({ type: "settle", ...pay, key: send.keyFor(pay), sure }, 0, setTwice);
    if (!r) return setBusy(false); // stays busy on the way out, so the screen doesn't react to its own payment
    { send.done(); setTwice(""); cheer(`${nameOf(from)} paid ${to === me ? "you" : firstName(to)}`, money(value, currency)); go(groupId ? { name: "group", id: groupId } : { name: "home" }, { replace: true }); }
  }
  const debt = f0 && t0 ? allDebts(state.expenses, state.groups).find((d) => d.from === f0 && d.to === t0 && d.currency === currency && d.groupId === (groupId ?? null)) : undefined;
  // Someone may record this same payment, or change an expense behind it, while this screen is open.
  const [had] = useState(!!debt), moved = had && !busy && (debt?.amount ?? 0) !== amount ? (debt ? "changed" : "gone") : "";
  const picker = (label: string, v: number, set: (n: number) => void) => <label className="field"><span>{label}</span><select className="input" value={v} onChange={(e) => set(+e.target.value)}>{ids.map((i) => <option key={i} value={i}>{nameOf(i)}</option>)}</select></label>;
  return <div className="page">
    <header className="head"><div className="head-bar"><button className="link" onClick={onCancel}>Cancel</button></div><h1 className="title">Record a<em>payment.</em></h1></header>
    <div className="stack-lg">
      {f0 && t0 ? <div className="row"><Avatar id={from} size={48} /><p className="serif grow" style={{ fontSize: 26, lineHeight: 1.15 }}>{nameOf(from)} {from === me ? "pay" : "pays"} {to === me ? "you" : nameOf(to)}</p><Avatar id={to} size={48} /></div> : <div className="two">{picker("Who paid", from, setFrom)}{picker("Who got it", to, setTo)}</div>}
      <div className="amount-row"><label className="field"><span>Amount</span><input className="input num" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} /></label><label className="field"><span>Currency</span><select className="input" disabled={!!amount} value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label></div>
      {amount && value > 0 && value !== amount ? <p className="small soft">The full amount is {money(amount, currency)}.</p> : null}
      {moved === "gone" && <p className="banner" role="status">This has just been settled. There's nothing left to pay here.</p>}
      {moved === "changed" && debt && <p className="banner" role="status">This just changed to {money(debt.amount, debt.currency)}. <button className="link" onClick={() => go({ name: "settle", from: f0, to: t0, amount: debt.amount, currency, groupId }, { replace: true })}>Use that</button></p>}
      {debt && <Covers d={debt} />}
      <div className="two"><label className="field"><span>Date</span><input className="input" type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></label><label className="field"><span>Note</span><input className="input" maxLength={200} value={notes} onChange={(e) => setNotes(e.target.value)} /></label></div>
      <div className="stack">
{from === me && currency === "INR" && upi && <PayTo name={who(to).name} upi={upi} amount={value} busy={busy} onPaid={() => save()} />}
        {from === me && currency === "INR" && !upi && <p className="small soft">{firstName(to)} hasn't added a UPI ID, so pay them your usual way.</p>}
        <button className="btn primary wide" disabled={busy} onClick={() => save()}>Record payment</button>
      </div>
    </div>
    {twice && <Sheet title="Already recorded" onClose={() => setTwice("")}><p className="soft" style={{ marginBottom: 18 }}>{twice}</p><div className="stack"><button className="btn dark wide" onClick={() => setTwice("")}>Don't record it</button><button className="btn wide" disabled={busy} onClick={() => save(true)}>Record it again</button></div></Sheet>}
  </div>;
}
