"use client";
import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/format";
import { DeleteSheet } from "../DeleteSheet";
import { useApp } from "../store";
import { Sheet } from "../motion";
import { Icon } from "../ui";
import { useDraft } from "../useDraft";

/** Editing rises over the expense as one sheet of plain rows. */
export default function ExpenseEdit({ id }: { id: string }) {
  const { state, back, run, toast } = useApp();
  const d = useDraft({ id }), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false);
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  async function save() {
    const expense = d.build();
    if (!expense || busy) return;
    setBusy(true);
    const ok = await run({ type: "saveExpense", expense });
    setBusy(false);
    if (ok) { toast("Saved"); if (here.current) back(); } // they may have put the sheet away already
  }
  if (!d.e) return <Sheet title="Edit" onClose={back}><p className="soft">This expense isn't here any more.</p></Sheet>;
  const group = state.groups.find((g) => g.id === d.groupId);
  return <>
    <Sheet title="Edit" tall onClose={back} action={<button className="btn sm dark" disabled={busy} onClick={save}>{busy ? "Saving" : "Save"}</button>}>
      <div className="rows">
        <label className="rows-amt"><span aria-hidden="true">{money(0, d.currency).replace(/[\d.,\s]/g, "")}</span><input aria-label="Amount" inputMode="decimal" value={d.amt} onChange={(x) => d.setAmt(x.target.value)} /></label>
        <label><span>What for</span><input aria-label="What for" maxLength={100} value={d.desc} onChange={(x) => d.setDesc(x.target.value)} /></label>
      </div>
      <div className="rows">
        <button onClick={() => d.openSheet("payer")}><span>Paid by</span><b>{d.payerText}</b><Icon name="next" size={16} /></button>
        <label><span>Paid with</span><select aria-label="Paid with" value={d.via ?? ""} onChange={(x) => d.setVia((x.target.value || null) as typeof d.via)}><option value="">Not noted</option><option value="upi">UPI</option><option value="cash">Cash</option></select></label>
        <button onClick={() => d.openSheet("split")}><span>Split</span><b>{d.splitText}{d.each ? `, ${d.each}` : ""}</b><Icon name="next" size={16} /></button>
        {group && <div><span>Group</span><b>{group.name}</b></div>}
      </div>
      <div className="stack" style={{ marginTop: 20 }}>{d.details}<button className="btn danger wide" onClick={() => setAsk(true)}>Delete expense</button></div>
    </Sheet>
    {d.sheets}
    {ask && <DeleteSheet e={d.e} onClose={() => setAsk(false)} onDone={back} />}
  </>;
}
