"use client";
import { netsOf } from "@/lib/split";
import type { Currency, Group } from "@/lib/types";
import { useApp } from "../store";
import { Empty, Header, Money, Section } from "../ui";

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
      <span className="grow"><span className="item-title ellipsis" style={{ display: "block" }}>{g.name}</span><span className="item-sub">{g.members.length} people</span></span>
      <span className="right">{nets.length ? nets.map(([c, v]) => <span key={c} style={{ display: "block" }}><span className="small soft">{v > 0 ? "owed " : "you owe "}</span><Money amount={v} currency={c} tone="auto" /></span>) : <span className="small soft">even</span>}</span>
    </button>
  );
}
export default function Groups() {
  const { state, go } = useApp();
  const open = state.groups.filter((g) => !g.archived), old = state.groups.filter((g) => g.archived);
  return (
    <div className="page">
      <Header title="Your" italic="groups." action={<button className="btn sm dark" onClick={() => go({ name: "groupForm" })}>New group</button>} />
      {open.length ? <div style={{ borderTop: "1px solid var(--ink)" }}>{open.map((g) => <GroupRow key={g.id} g={g} />)}</div> : <Empty title="No groups yet" text="Make one for a trip, a flat or a project, and everyone in it sees the same expenses." action={<button className="btn primary" onClick={() => go({ name: "groupForm" })}>Make a group</button>} />}
      {old.length > 0 && <Section title="Archived" dot="black">{old.map((g) => <GroupRow key={g.id} g={g} />)}</Section>}
    </div>
  );
}
