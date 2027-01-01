"use client";
import { netsOf } from "@/lib/split";
import { TRIP_GROUP, type Currency, type Group } from "@/lib/types";
import { useApp } from "../store";
import { Header, Icon, Money, Section } from "../ui";

export function myNets(expenses: ReturnType<typeof useApp>["state"]["expenses"], groupId: string, me: number): [Currency, number][] {
  const list = expenses.filter((e) => e.groupId === groupId && !e.deleted);
  return [...new Set(list.map((e) => e.currency))].map((c) => [c, netsOf(list.filter((e) => e.currency === c))[me] ?? 0] as [Currency, number]).filter(([, v]) => v);
}
export function GroupRow({ g }: { g: Group }) {
  const { state, me, go } = useApp();
  const nets = myNets(state.expenses, g.id, me);
  return (
    <button className="item" onClick={() => go({ name: "group", id: g.id })}>
      <span className={`petal ${g.color}`} style={{ width: 26, height: 18, margin: "0 6px" }} />
      <span className="grow"><span className="item-title ellipsis" style={{ display: "block" }}>{g.name}</span><span className="item-sub">You and {g.members.length - 1} {g.members.length === 2 ? "other" : "others"}</span></span>
      <span className="right">{nets.length ? nets.map(([c, v]) => <span key={c} style={{ display: "block" }}><span className="small soft">{v > 0 ? "owed " : "you owe "}</span><Money amount={v} currency={c} tone="auto" /></span>) : <span className="small soft">even</span>}</span>
    </button>
  );
}
/** The shared trip group always comes first. */
export const tripFirst = (a: Group, b: Group) => Number(b.id === TRIP_GROUP) - Number(a.id === TRIP_GROUP);

export default function Groups() {
  const { state, go } = useApp();
  const open = state.groups.filter((g) => !g.archived).sort(tripFirst), old = state.groups.filter((g) => g.archived);
  return (
    <div className="page">
      <Header title="Your" italic={open.length === 1 ? "group." : "groups."} />
      {open.length > 0 && <div style={{ borderTop: "1px solid var(--ink)" }}>{open.map((g) => <GroupRow key={g.id} g={g} />)}</div>}
      <button className="btn wide" style={{ marginTop: 24 }} onClick={() => go({ name: "groupForm" })}><Icon name="plus" size={18} />{open.length ? "Create another group" : "Create a group"}</button>
      {old.length > 0 && <Section title="Archived" dot="black">{old.map((g) => <GroupRow key={g.id} g={g} />)}</Section>}
    </div>
  );
}
