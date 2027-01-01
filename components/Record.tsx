"use client";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { categoryLabel, money } from "@/lib/format";
import { useApp } from "./store";
import { Icon } from "./ui";
import { Roll, Typed } from "./motion";
import { QUICK, useDraft } from "./useDraft";

/** The add screen that lives on the sky, underneath the paper. It stays mounted so a tap can open the keyboard at once. */
export default function Record({ open, groupId, withPerson, onSave }: { open: boolean; groupId?: string; withPerson?: number; onSave: (e: NonNullable<ReturnType<ReturnType<typeof useDraft>["build"]>>) => void }) {
  const { back, go, me, firstName } = useApp();
  const d = useDraft({ groupId, withPerson });
  const pay = d.quick?.repay; // "500 to dev" is a payment, so it goes to Settle up instead
  const input = useRef<HTMLInputElement>(null), ruler = useRef<HTMLSpanElement>(null);
  const [view, setView] = useState({ height: 0, width: 390, top: 0 }), [size, setSize] = useState(84), [long, setLong] = useState(false);
  const tight = view.height > 0 && view.height < 600;

  // Use exactly the space above the keyboard.
  useEffect(() => {
    const v = window.visualViewport;
    const fit = () => { if (!v || v.scale === 1) setView({ height: Math.round(v?.height ?? innerHeight), width: Math.min(480, innerWidth), top: Math.round(v?.offsetTop ?? 0) }); };
    fit(); v?.addEventListener("resize", fit); v?.addEventListener("scroll", fit); // iPhones may slide the page under the keyboard
    return () => { v?.removeEventListener("resize", fit); v?.removeEventListener("scroll", fit); };
  }, []);
  useEffect(() => { if (open && document.activeElement !== input.current) input.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => { if (!open) d.closeSheet(); }, [open]); // eslint-disable-line
  // The line shrinks to fit as it grows.
  useLayoutEffect(() => {
    const w = (ruler.current?.offsetWidth ?? 0) / 100, most = tight ? 58 : 88;
    setLong(w * 17 > view.width - 40); // past this it scrolls, showing the end being typed
    setSize(w ? Math.max(17, Math.min(most, (view.width - 56) / w)) : most);
  }, [d.line, view, tight]);

  const word = QUICK.find(([w]) => w.toLowerCase() === d.quick?.text.toLowerCase())?.[0];
  function choose(label: string, c: (typeof QUICK)[number][1]) {
    const w = label.toLowerCase();
    if (d.quick?.text && !word) { d.setCategory(c); return; } // keep what they typed, just file it
    d.setCategory(null);
    if (word) d.setLine(d.line.replace(new RegExp(`\\b${word}\\b`, "i"), w));
    else if (/^[\s\d.,]+$/.test(d.line)) d.setLine(`${d.line.trim()} ${w}`);
    else d.setLine(`${w} ${d.line.trim()}`); // in front, so it can't split a sum or a name apart
  }
  function submit(ev: FormEvent) {
    ev.preventDefault();
    if (pay && d.total) { input.current?.blur(); return go({ name: "settle", ...pay, amount: d.total, currency: d.currency, groupId: d.groupId ?? undefined }, { replace: true }); }
    const e = d.build();
    if (!e) return d.total ? undefined : input.current?.focus();
    input.current?.blur();
    onSave(e);
  }
  // Pull down to put it away.
  const from = useRef<number | null>(null);
  const keep = (ev: React.MouseEvent) => ev.preventDefault(); // tapping a button shouldn't close the keyboard
  return (
    <div id="record" className={`record${tight ? " tight" : ""}`} inert={!open} style={{ height: view.height || "100%", top: view.top }}
      onTouchStart={(t) => { from.current = t.currentTarget.contains(t.target as Node) ? t.touches[0].clientY : null; /* not the pop-ups, which React counts as inside */ }} onTouchEnd={(t) => { if (from.current !== null && t.changedTouches[0].clientY - from.current > 90) { input.current?.blur(); back(); } from.current = null; }}>
      <form onSubmit={submit}>
        <div className="qa-bar">
          <button type="button" className="icon-btn" aria-label="Cancel" onClick={() => { input.current?.blur(); back(); }}><Icon name="close" /></button>
          <span className="qa-pick"><span className="qa-group" aria-hidden="true">{d.openGroups.find((g) => g.id === d.groupId)?.name ?? "No group"}</span><select aria-label="Group" value={d.groupId ?? ""} onChange={(x) => d.pickGroup(x.target.value)}>{d.openGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}<option value="">No group</option></select></span>
          <button type="button" className="icon-btn" style={{ justifyContent: "flex-end" }} onClick={d.openMore}>More</button>
        </div>
        <label className="say">
          <span className={`say-line${long ? " long" : ""}`} style={{ fontSize: size }}>
            {d.line ? <Typed text={d.line} /> : <span className="say-zero" aria-hidden="true">0</span>}
            <input id="quick-line" ref={input} aria-label="Amount and what it was for" placeholder=" " autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} enterKeyHint="done" maxLength={90} value={d.line} onChange={(x) => { d.setLine(x.target.value); if (!x.target.value) d.setCategory(null); }} />
          </span>
          <span className="say-hint" key={d.line ? d.category : "hint"}>{pay ? "A payment, not an expense" : d.line ? (d.category === "other" ? "" : categoryLabel(d.category)) : <>Just type it<br />“1200 dinner with Dev”</>}</span>
          <span className="say-ruler" ref={ruler} aria-hidden="true">{d.line}</span>
        </label>
        <div className="via" role="group" aria-label="Paid with, optional" style={pay ? { visibility: "hidden" } : undefined}><span>{d.payerText === "You" ? "You paid by" : "Paid by"}</span>{(["upi", "cash"] as const).map((v) => <button key={v} type="button" aria-pressed={d.via === v} onMouseDown={keep} onClick={() => d.setVia(d.via === v ? null : v)}>{v === "upi" ? "UPI" : "Cash"}</button>)}</div>
        <div className="qa-chips" role="group" aria-label="Suggestions">{QUICK.map(([label, c]) => <button key={label} type="button" className="chip" aria-pressed={!!d.quick?.text && !pay && d.category === c} onMouseDown={keep} onClick={() => choose(label, c)}>{label}</button>)}</div>
        <div className="split" style={pay ? { visibility: "hidden" } : undefined}>
          <button type="button" onClick={() => d.openSheet("payer")}><span className="what">Paid by</span><b className="ellipsis">{d.payerText}</b></button>
          <button type="button" onClick={() => d.openSheet("split")}><span className="what">{d.each || "Split"}</span><b className={`ellipsis${d.nobody && d.total ? " owe" : ""}`}>{d.splitText}</b></button>
        </div>
        <button className="btn go" aria-disabled={!d.total} data-faded={!d.total || (!pay && d.nobody)}>{pay ? "Record" : "Add"}{d.total > 0 && <>&nbsp;<Roll value={money(d.total, d.currency)} /></>}{pay && <>&nbsp;{pay.from === me ? `to ${firstName(pay.to)}` : `from ${firstName(pay.from)}`}</>}</button>
      </form>
      {open && d.sheets}
    </div>
  );
}
