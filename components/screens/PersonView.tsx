"use client";
import { BASE } from "@/lib/base";
import { useState } from "react";
import type { Currency, PersonId } from "@/lib/types";
import { allDebts } from "@/lib/split";
import { money } from "@/lib/format";
import { UpiId } from "../PayTo";
import { useApp, useSendKey } from "../store";
import { Avatar, Empty, ExpenseRow, Header, Money, Section, Sheet } from "../ui";

export default function PersonView({ id }: { id: PersonId }) {
  const { state, me, person, firstName, go, run, refresh, toast, cheer } = useApp();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = useSendKey();
  if (!state.people.some((p) => p.id === id)) return <main className="page"><Header title="Not found" back /><Empty title="This person isn't on the list" /></main>;

  const first = firstName(id);
  const debts = allDebts(state.expenses, state.groups).filter((d) => (d.from === me && d.to === id) || (d.from === id && d.to === me));
  const totals = new Map<Currency, number>();
  for (const d of debts) totals.set(d.currency, (totals.get(d.currency) ?? 0) + (d.to === me ? d.amount : -d.amount));
  const open = [...totals].filter(([, v]) => v !== 0);
  const owed = open.filter(([, v]) => v > 0);
  const place = (groupId: string | null) => (groupId ? state.groups.find((g) => g.id === groupId)?.name ?? "A group" : "Outside groups");
  const shared = state.expenses.filter((e) => !e.deleted && [me, id].every((p) => e.payers[p] || e.shares[p]))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const [twice, setTwice] = useState("");
  async function settleAll(sure = false) {
    setBusy(true);
    const pay = { date: state.today, notes: "", payments: debts.map(({ from, to, amount, currency, groupId }) => ({ from, to, amount, currency, groupId })) };
    const ok = await run({ type: "settle", ...pay, key: send.keyFor(pay), sure }, 0, (q) => { setConfirm(false); setTwice(q); refresh(); });
    setBusy(false);
    if (ok) { send.done(); setConfirm(false);  setTwice(""); cheer("All settled", `You and ${first} are even`); }
  }
  async function remind() {
    const text = `Hi ${first}, a reminder that you owe me ${owed.map(([c, v]) => money(v, c)).join(" and ")} on Splitright. ${location.origin}${BASE}`;
    if (navigator.share) {
      try { await navigator.share({ text }); return; } catch (e) { if ((e as Error).name === "AbortError") return; }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }

  return (
    <main className="page">
      <Header title={person(id).name} back action={<Avatar id={id} size={44} />} />
      <div style={{ fontSize: 18 }}>
        {id === me ? <p>This is you.</p> : open.length ? open.map(([c, v]) => (
          <p key={c}>{v > 0 ? `${first} owes you ` : `You owe ${first} `}<Money amount={v} currency={c} tone="auto" /></p>
        )) : <p className="soft">{debts.length ? "The amounts below cancel out." : `You and ${first} are settled up.`}</p>}
      </div>
      {id !== me && person(id).upi && <div style={{ marginTop: 16 }}><UpiId id={person(id).upi!} /></div>}
      {id !== me && (
        <div className="wrap" style={{ marginTop: 18 }}>
          {debts.length > 0
            ? <button className="btn" onClick={() => setConfirm(true)}>Settle everything</button>
            : <button className="btn" onClick={() => go({ name: "settle", person: id })}>Record a payment</button>}
          {owed.length > 0 && <button className="btn" onClick={remind}>Send reminder</button>}
        </div>
      )}
      {debts.length > 0 && (
        <Section title="Where it comes from" dot="yellow">
          {debts.map((d) => (
            <div className="item" key={`${d.groupId}${d.currency}`}>
              <span className="grow">
                <span className="item-title ellipsis" style={{ display: "block" }}>{place(d.groupId)}</span>
                <span className="item-sub">{d.to === me ? `${first} owes you ` : "You owe "}<Money amount={d.amount} currency={d.currency} tone={d.to === me ? "owed" : "owe"} /></span>
              </span>
              <button className="btn sm" aria-label={`Settle ${money(d.amount, d.currency)}, ${place(d.groupId)}`}
                onClick={() => go({ name: "settle", from: d.from, to: d.to, amount: d.amount, currency: d.currency, groupId: d.groupId ?? undefined })}>Settle</button>
            </div>
          ))}
        </Section>
      )}
      <Section title="Shared expenses">
        {shared.length ? shared.map((e) => <ExpenseRow key={e.id} e={e} showGroup />) : <Empty title="Nothing shared yet" text={`Expenses you split with ${first} show up here.`} />}
      </Section>
      {twice && <Sheet title="Already recorded" onClose={() => setTwice("")}><p className="soft" style={{ marginBottom: 18 }}>{twice}</p><div className="stack"><button className="btn dark wide" onClick={() => setTwice("")}>Don't record it</button>{debts.length > 0 && <button className="btn wide" disabled={busy} onClick={() => settleAll(true)}>Record it again</button>}</div></Sheet>}
      {confirm && (
        <Sheet title="Settle everything" onClose={() => setConfirm(false)}>
          <p className="soft">This records {debts.length === 1 ? "this payment" : `these ${debts.length} payments`} as already made. It doesn't move any money.</p>
          <div style={{ margin: "12px 0 20px" }}>
            {debts.map((d) => (
              <div className="item" key={`${d.groupId}${d.currency}`}>
                <span className="grow"><span style={{ display: "block" }}>{d.from === me ? `You paid ${first}` : `${first} paid you`}</span><span className="item-sub">{place(d.groupId)}</span></span>
                <Money amount={d.amount} currency={d.currency} />
              </div>
            ))}
          </div>
          <button className="btn primary wide" disabled={busy || !debts.length} onClick={() => settleAll()}>{busy ? "Recording" : debts.length === 1 ? "Record payment" : "Record payments"}</button>
        </Sheet>
      )}
    </main>
  );
}
