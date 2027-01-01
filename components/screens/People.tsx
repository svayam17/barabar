"use client";
import { useLayoutEffect, useMemo, useState, type FormEvent } from "react";
import type { Currency } from "@/lib/types";
import { allDebts } from "@/lib/split";
import { glide, remember } from "../glide";
import { useApp } from "../store";
import { Invite } from "../Invite";
import { Avatar, Empty, Header, Icon, Money } from "../ui";

type Filter = "all" | "owed" | "owe";
const FILTERS: { id: Filter; label: string }[] = [{ id: "all", label: "Everyone" }, { id: "owed", label: "Owes you" }, { id: "owe", label: "You owe" }];

export default function People() {
  const { state, me, go, run, toast } = useApp();
  const [adding, setAdding] = useState(false), [name, setName] = useState(""), [busy, setBusy] = useState(false);
  async function add(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const ok = await run({ type: "addPerson", name: name.trim() });
    setBusy(false);
    if (ok) { toast(`${name.trim()} added`); setName(""); setAdding(false); }
  }
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  useLayoutEffect(glide);
  const balances = useMemo(() => {
    const m = new Map<number, Map<Currency, number>>();
    for (const d of allDebts(state.expenses, state.groups)) {
      if (d.from !== me && d.to !== me) continue;
      const other = d.from === me ? d.to : d.from;
      const b = m.get(other) ?? m.set(other, new Map()).get(other)!;
      b.set(d.currency, (b.get(d.currency) ?? 0) + (d.to === me ? d.amount : -d.amount));
    }
    return m;
  }, [state, me]);

  const rows = state.people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase())).map((p) => ({
    p, open: [...(balances.get(p.id) ?? [])].filter(([, v]) => v !== 0),
  })).filter(({ open }) => filter === "all" || open.some(([, v]) => (filter === "owed" ? v > 0 : v < 0)))
    .sort((a, b) => Number(b.p.id === me) - Number(a.p.id === me) || Number(b.open.length > 0) - Number(a.open.length > 0) || a.p.name.localeCompare(b.p.name));

  return (
    <main className="page">
      <Header title="The" italic="people." />
      <div className="stack">
        {state.space.code && <Invite group={state.space.name} code={state.space.code} />}
        {state.space.canAdd && (adding ? <form className="row" onSubmit={add}><input className="input grow" autoFocus maxLength={40} aria-label="New person's name" placeholder="Their name" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn dark" disabled={busy || !name.trim()}>Add</button></form> : <button className="btn" onClick={() => setAdding(true)}><Icon name="plus" size={18} />Add a person</button>)}
        <input className="input" type="search" aria-label="Search people" placeholder="Search people" value={q} onChange={(e) => { remember(); setQ(e.target.value); }} />
        <div className="wrap" role="group" aria-label="Filter by balance">
          {FILTERS.map((f) => <button key={f.id} className="chip" aria-pressed={filter === f.id} onClick={() => { remember(); setFilter(f.id); }}>{f.label}</button>)}
        </div>
      </div>
      <div style={{ marginTop: 16, borderTop: "1px solid var(--line-strong)" }}>
        {rows.map(({ p, open }) => (
          <button key={p.id} data-row={`p${p.id}`} className="item" onClick={() => go(p.id === me ? { name: "you" } : { name: "person", id: p.id })}>
            <Avatar id={p.id} />
            <span className="grow">
              <span className="item-title ellipsis" style={{ display: "block" }}>{p.name}</span>
              {(p.id === me || !p.joined) && <span className="item-sub">{p.id === me ? "This is you" : "Hasn't signed in yet"}</span>}
            </span>
            <span className="right">
              {p.id !== me && (open.length ? open.map(([c, v]) => (
                <span key={c} style={{ display: "block" }}><span className="small soft">{v > 0 ? "owes you " : "you owe "}</span><Money amount={v} currency={c} tone="auto" /></span>
              )) : <span className="small soft">settled</span>)}
            </span>
          </button>
        ))}
      </div>
      {!rows.length && <Empty title={q ? "No one by that name" : filter === "owed" ? "Nobody owes you" : "You don't owe anyone"} text={q ? "Check the spelling, or clear the filter." : undefined} />}
    </main>
  );
}
