"use client";
import { useState } from "react";
import { money } from "@/lib/format";
import type { Expense } from "@/lib/types";
import { useApp } from "./store";
import { Sheet } from "./motion";

/** Asks before deleting. The same words wherever it's opened from. */
export function DeleteSheet({ e, onClose, onDone }: { e: Expense; onClose: () => void; onDone?: () => void }) {
  const { run, toast } = useApp();
  const [busy, setBusy] = useState(false), pay = e.kind === "settlement";
  async function remove() {
    if (busy) return;
    setBusy(true);
    const ok = await run({ type: "deleteExpense", id: e.id });
    setBusy(false);
    if (ok) { toast("Deleted. You can restore it from Activity."); onClose(); onDone?.(); }
  }
  return (
    <Sheet title="Delete this?" onClose={onClose}>
      <p className="soft" style={{ marginBottom: 18, overflowWrap: "anywhere" }}>{pay ? "This payment" : e.description}, {money(e.amount, e.currency)}. Everyone's balances change straight away{e.repeat !== "none" ? ", and it stops repeating" : ""}. You can restore it later from Activity.</p>
      <button className="btn danger wide" disabled={busy} onClick={remove}>{pay ? "Delete payment" : "Delete expense"}</button>
    </Sheet>
  );
}
/** Edit and Delete for one expense in a list. */
export function RowActions({ e, title, onClose }: { e: Expense; title: string; onClose: () => void }) {
  const { go } = useApp();
  const [ask, setAsk] = useState(false);
  if (ask) return <DeleteSheet e={e} onClose={onClose} />;
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="stack">
        {e.kind === "expense" && <button className="btn dark wide" onClick={() => { onClose(); go({ name: "expenseForm", id: e.id }); }}>Edit</button>}
        <button className="btn danger wide" onClick={() => setAsk(true)}>Delete</button>
      </div>
    </Sheet>
  );
}
