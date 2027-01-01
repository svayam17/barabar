"use client";
import { useState } from "react";
import type { Activity } from "@/lib/types";
import { longDate, money } from "@/lib/format";
import { useApp } from "../store";
import { Avatar, Empty, Header, Section } from "../ui";

const dayOf = (at: string) => new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const timeOf = (at: string) => new Date(at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

export default function ActivityView() {
  const { state, me, go, run, toast, firstName } = useApp();
  const [busy, setBusy] = useState("");
  const yesterday = new Date(Date.parse(state.today + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);
  const days = new Map<string, Activity[]>();
  for (const a of [...state.activity].sort((x, y) => y.at.localeCompare(x.at))) {
    const d = dayOf(a.at);
    days.has(d) ? days.get(d)!.push(a) : days.set(d, [a]);
  }
  // Offer "Restore" once per deleted expense, on its newest deletion.
  const seen = new Set<string>();
  const restorable = new Set([...days.values()].flat().filter((a) => {
    if (a.type !== "expense_deleted" || !a.expenseId || seen.has(a.expenseId)) return false;
    seen.add(a.expenseId);
    return state.expenses.some((e) => e.id === a.expenseId && e.deleted);
  }).map((a) => a.id));

  function line(a: Activity): string {
    const who = a.by === me ? "You" : firstName(a.by);
    const e = a.expenseId ? state.expenses.find((x) => x.id === a.expenseId) : undefined;
    switch (a.type) {
      case "expense_added": return `${who} added ${a.text}`;
      case "expense_edited": return `${who} edited ${a.text}`;
      case "expense_deleted": return `${who} deleted ${a.text}`;
      case "expense_restored": return `${who} restored ${a.text}`;
      case "expense_repeated": return `${a.text} repeated`;
      case "commented": return `${who} commented${e ? ` on ${e.kind === "settlement" ? "a payment" : e.description}` : ""}: ${a.text}`;
      case "group_created": return `${who} created ${a.text}`;
      case "group_edited": return `${who} edited ${a.text}`;
      case "group_archived": return `${who} archived ${a.text}`;
      case "group_restored": return `${who} brought back ${a.text}`;
      case "settled": {
        if (!e) return `${who} recorded a payment`;
        const from = +Object.keys(e.payers)[0], to = +Object.keys(e.shares)[0];
        return `${from === me ? "You" : firstName(from)} paid ${to === me ? "you" : firstName(to)} ${money(e.amount, e.currency)}`;
      }
    }
  }
  async function restore(id: string) {
    setBusy(id);
    if (await run({ type: "restoreExpense", id })) toast("Restored");
    setBusy("");
  }

  return (
    <main className="page">
      <Header title="What" italic="happened." />
      {!days.size && <Empty title="Nothing yet" text="New expenses, payments and comments show up here." />}
      {[...days].map(([day, list]) => (
        <Section key={day} title={day === state.today ? "Today" : day === yesterday ? "Yesterday" : longDate(day)}>
          {list.map((a) => {
            const e = a.expenseId ? state.expenses.find((x) => x.id === a.expenseId) : undefined;
            const g = a.groupId ? state.groups.find((x) => x.id === a.groupId) : undefined;
            const open = e ? () => go({ name: "expense", id: e.id }) : g ? () => go({ name: "group", id: g.id }) : undefined;
            return (
              <div className="item" key={a.id}>
                <button className="row grow" onClick={open} disabled={!open} style={{ minHeight: 44 }}>
                  <Avatar id={a.by} size={36} />
                  <span className="grow" style={{ overflowWrap: "anywhere" }}>
                    <span style={{ display: "block" }}>{line(a)}</span>
                    <span className="item-sub">{timeOf(a.at)}{a.expenseId && g ? `, in ${g.name}` : ""}</span>
                  </span>
                </button>
                {restorable.has(a.id) && <button className="btn sm" disabled={busy === a.expenseId} onClick={() => restore(a.expenseId!)}>Restore</button>}
              </div>
            );
          })}
        </Section>
      ))}
    </main>
  );
}
