"use client";
import { useState } from "react";
import { CURRENCIES } from "@/lib/format";
import type { Currency, Group } from "@/lib/types";
import { useApp } from "../store";
import { Avatar, Header, Icon } from "../ui";

export function PeoplePicker({ ids, picked, onToggle, locked }: { ids: number[]; picked: number[]; onToggle: (id: number) => void; locked?: number }) {
  const { person, nameOf, me } = useApp();
  const [q, setQ] = useState("");
  return <div>
    {ids.length > 8 && <input className="input" type="search" placeholder="Search names" aria-label="Search names" style={{ marginTop: 12 }} value={q} onChange={(e) => setQ(e.target.value)} />}
    {ids.filter((i) => person(i).name.toLowerCase().includes(q.toLowerCase())).map((i) => <button key={i} type="button" role="checkbox" aria-checked={picked.includes(i)} disabled={i === locked} className="item" style={{ minHeight: 56, padding: "9px 0" }} onClick={() => onToggle(i)}><Avatar id={i} size={34} /><span className="item-title grow">{i === me ? `${nameOf(i)} (${person(i).name})` : nameOf(i)}</span><span className="tick"><Icon name="check" size={16} /></span></button>)}
  </div>;
}
export default function GroupForm({ id }: { id?: string }) {
  const { state, me, run, go, back, toast } = useApp();
  const g = state.groups.find((x) => x.id === id);
  const [seen] = useState(g?.members);
  const [name, setName] = useState(g?.name ?? ""), [color, setColor] = useState<Group["color"]>(g?.color ?? "blue");
  const [members, setMembers] = useState<number[]>(g?.members ?? [me]), [simplify, setSimplify] = useState(g?.simplify ?? true);
  const [currency, setCurrency] = useState<Currency>(g?.currency ?? "INR"), [busy, setBusy] = useState(false), [more, setMore] = useState(!!g);
  const all = state.people.map((p) => p.id);
  async function save() {
    if (!name.trim()) return toast("Give the group a name.");
    if (members.length < 2) return toast("Add at least one more person.");
    setBusy(true);
    const r = await run({ type: "saveGroup", group: { id, name: name.trim(), color, members, simplify, currency, seen } });
    setBusy(false);
    if (r) { toast(id ? "Group saved" : "Group created"); id ? back() : go({ name: "group", id: r.id! }, { replace: true }); }
  }
  if (id && !g) return <div className="page"><Header title="Group" italic="not found." /><p className="soft">You're no longer in this group.</p></div>;
  return (
    <div className="page">
      <Header title={g ? "Edit" : "New"} italic="group." back />
      <div className="stack-lg">
        <label className="field"><span>Name</span><input className="input" maxLength={60} value={name} placeholder="Goa trip" onChange={(e) => setName(e.target.value)} /></label>
        <section><div className="section-head"><h2 className="section-title"><span className="petal yellow" />People</h2><span className="small soft">{members.length} of {all.length}</span>
          <button className="link" onClick={() => setMembers(members.length === all.length ? [me] : all)}>{members.length === all.length ? "Clear" : "Add everyone"}</button></div>
          <PeoplePicker ids={[me, ...all.filter((x) => x !== me)]} picked={members} locked={me} onToggle={(i) => setMembers(members.includes(i) ? members.filter((x) => x !== i) : [...members, i])} /></section>
        {more ? <><div className="two">
          <div className="field"><span>Colour</span><div className="row" role="radiogroup" aria-label="Colour" style={{ gap: 4, minHeight: 50 }}>{(["blue", "red", "yellow", "black"] as const).map((c) => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} onClick={() => setColor(c)} style={{ width: 38, height: 44, display: "grid", placeItems: "center", borderBottom: color === c ? "3px solid var(--ink)" : "3px solid transparent" }}><span className={`petal ${c}`} style={{ width: 28, height: 19 }} /></button>)}</div></div>
          <label className="field"><span>Currency</span><select className="input" value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        </div>
        <button type="button" role="switch" aria-checked={simplify} className="row between" onClick={() => setSimplify(!simplify)}><span><b style={{ fontWeight: 600 }}>Simplify debts</b><br /><span className="small soft">Fewer payments to settle the same totals</span></span><span className="switch" /></button></> : <button className="link" style={{ justifySelf: "center" }} onClick={() => setMore(true)}>Colour, currency and more</button>}
        <button className="btn primary wide" disabled={busy} onClick={save}>{g ? "Save group" : "Create group"}</button>
        {g && <button className="btn wide" onClick={async () => { if (await run({ type: "archiveGroup", id: g.id, archived: !g.archived })) { toast(g.archived ? "Group restored" : "Group archived"); go({ name: "groups" }, { replace: true }); } }}>{g.archived ? "Restore group" : "Archive group"}</button>}
      </div>
    </div>
  );
}
