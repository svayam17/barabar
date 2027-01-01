"use client";
import { BASE } from "@/lib/base";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { parseQuick } from "@/lib/quick";
import { CATEGORIES, CURRENCIES, categoryLabel, money, parseMoney, plain } from "@/lib/format";
import { computeShares } from "@/lib/split";
import type { Amounts, Category, Currency, ExpenseInput, Repeat, Split, SplitItem, Via } from "@/lib/types";
import { useApp } from "./store";
import { Avatar, Icon, Sheet } from "./ui";
import { tripFirst } from "./screens/Groups";

type Mode = Split["mode"];
const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "equal", label: "Equally", hint: "Everyone ticked pays the same." }, { id: "exact", label: "Amounts", hint: "Type what each person owes." },
  { id: "percent", label: "Percent", hint: "Must add up to 100." }, { id: "shares", label: "Shares", hint: "Two shares pay twice as much as one." },
  { id: "adjust", label: "Extras", hint: "Split equally, plus an extra for some people." }, { id: "items", label: "By item", hint: "List what was bought. Tax and tip spread in proportion." },
];
// One tap fills in both the name and the category.
export const QUICK: [string, Category][] = [["Food", "food"], ["Travel", "travel"], ["Fuel", "fuel"], ["Stay", "stay"], ["Drinks", "drinks"], ["Tickets", "fun"], ["Groceries", "groceries"], ["Shopping", "shopping"]];
const LAST = "splitright-last-group";
const lastGroup = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
interface ItemDraft { name: string; amount: string; people: number[] }

async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file), k = Math.min(1, 1500 / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
  for (const quality of [0.72, 0.5, 0.3]) { const u = c.toDataURL("image/jpeg", quality); if (u.length < 1_900_000) return u; }
  throw new Error("too big");
}

/** Everything about an expense being added or edited. Adding reads one typed line; editing uses separate fields. */
export function useDraft({ id, groupId: g0, withPerson }: { id?: string; groupId?: string; withPerson?: number }) {
  const { state, me, toast, nameOf, firstName, person } = useApp();
  const everyone = useMemo(() => [me, ...state.people.map((p) => p.id).filter((p) => p !== me)], [state.people, me]);
  const mineFirst = (ids: number[]) => everyone.filter((p) => ids.includes(p));
  const open = state.groups.filter((g) => !g.archived).sort(tripFirst);
  const [inARow, setRun] = useState(false);
  const [e] = useState(() => state.expenses.find((x) => x.id === id));
  const sp = e?.split;
  const [line, setLine] = useState("");
  const [groupSet, setGroupId] = useState<string | null | undefined>(e ? e.groupId : undefined);
  const isOpen = (id?: string | null) => !!id && open.some((g) => g.id === id);
  // Worked out fresh each time: a group can be archived while this screen waits underneath.
  const usual = isOpen(g0) ? g0! : withPerson ? null : isOpen(lastGroup()) ? lastGroup() : open[0]?.id ?? null;
  const groupId = e ? e.groupId : groupSet === null || isOpen(groupSet) ? groupSet! : usual;
  const group = state.groups.find((g) => g.id === groupId);
  // Say so if the group disappears from under a half-typed expense.
  const before = useRef(group);
  useEffect(() => {
    const old = before.current;
    before.current = group;
    if (!e && line && old && old.id !== group?.id && !isOpen(old.id)) toast(`${old.name} isn't open any more. This now goes to ${group?.name ?? "no group"}.`);
  }); // eslint-disable-line
  const [descIn, setDesc] = useState(e?.description ?? ""), [amt, setAmt] = useState(e ? plain(e.amount) : "");
  const [currencySet, setCurrency] = useState<Currency | null>(e?.currency ?? null);
  const [picked, setCategory] = useState<Category | null>(e?.category ?? null), [dateSet, setDate] = useState<string | null>(e?.date ?? null);
  const date = dateSet ?? state.today; // the app can stay open past midnight
  const [viaSet, setVia] = useState<Via | null | undefined>(e ? e.via : undefined); // undefined: go by the typed line
  const [notes, setNotes] = useState(e?.notes ?? ""), [repeat, setRepeat] = useState<Repeat>(e?.repeat ?? "none");
  // Without a group anyone on the list can be ticked. While editing, people already on it stay even if they left the group.
  const pool = useMemo(() => group ? mineFirst([...group.members, ...(e ? [...Object.keys(e.payers), ...Object.keys(e.shares)].map(Number) : [])]) : everyone, [group, everyone, e]); // eslint-disable-line
  const [payersSet, setPayersSet] = useState<number[]>(e ? Object.keys(e.payers).map(Number) : [me]);
  const [paid, setPaid] = useState<Record<number, string>>(e ? Object.fromEntries(Object.entries(e.payers).map(([k, v]) => [k, plain(v)])) : {});
  const [mode, setMode] = useState<Mode>(sp?.mode ?? "equal");
  const [innSet, setInnSet] = useState<number[] | null>(sp && "people" in sp ? sp.people : e ? Object.keys(e.shares).map(Number) : null); // null: nobody chosen yet
  const [vals, setVals] = useState<Record<number, string>>(() => sp && "values" in sp ? Object.fromEntries(Object.entries(sp.values).map(([k, v]) => [k, sp.mode === "shares" ? String(v) : plain(v)])) : {});
  const [items, setItems] = useState<ItemDraft[]>(sp?.mode === "items" ? sp.items.map((i) => ({ ...i, amount: plain(i.amount) })) : [{ name: "", amount: "", people: [] }]);
  const [receipt, setReceipt] = useState<string | null | undefined>(undefined);
  const [sheet, setSheet] = useState<"payer" | "split" | "more" | null>(null), [busy, setBusy] = useState(false);
  const [who, setWho] = useState<number | null>(null), [q, setQ] = useState("");

  // What the typed line says. Anything chosen by hand afterwards wins over it.
  const names = useMemo(() => pool.map((p) => ({ id: p, name: person(p).name })), [pool, person]);
  const quick = useMemo(() => (e ? null : parseQuick(line, { me, pool: names })), [e, line, me, names]);
  const [handPaid, setHandPaid] = useState(!!e), [handSplit, setHandSplit] = useState(!!e);
  const payers = !handPaid && quick?.payer ? [quick.payer] : payersSet;
  const inn = useMemo(() => (!handSplit && quick?.people) || innSet || (withPerson && !group ? [me, withPerson] : []), [handSplit, quick, innSet, group, me, withPerson]);
  const currency: Currency = currencySet ?? quick?.currency ?? group?.currency ?? "INR";
  const setPayers = (v: number[]) => { setHandPaid(true); setPayersSet(v); };
  const setInn = (v: number[]) => { setHandSplit(true); setInnSet(v); };
  const [many, setMany] = useState(payers.length > 1);
  const category: Category = picked ?? quick?.category ?? "other";
  const desc = quick ? quick.text || (category === "other" ? "Expense" : categoryLabel(category)) : descIn;
  const total = quick ? quick.amount ?? 0 : parseMoney(amt) ?? 0;
  const pickGroup = (v: string) => {
    const g = state.groups.find((x) => x.id === v);
    setGroupId(v || null); setInnSet(null); setHandSplit(false); setPayersSet([me]); setHandPaid(false); setPaid({}); setMany(false); setMode("equal"); setVals({}); setItems([{ name: "", amount: "", people: [] }]); setCurrency(null);
    if (!g) setSheet("split");
  };
  const chooseMode = (m: Mode) => { if (m === mode) return; setMode(m); setInn(inn); setVals(m === "shares" ? Object.fromEntries(inn.map((p) => [p, "1"])) : {}); };
  const openSheet = (s: "payer" | "split") => { setQ(""); setSheet(s); };

  const { split, shares, problem } = useMemo(() => {
    const nums = (f: (s: string) => number | null) => { const o: Amounts = {}; for (const p of pool) { const s = (vals[p] ?? "").trim(); if (!s) continue; const n = f(s); if (n === null || Number.isNaN(n)) throw new Error(`Check the number for ${nameOf(p)}.`); if (n) o[p] = n; } return o; };
    try {
      if (!total) throw new Error("Enter an amount above zero.");
      const s: Split = mode === "equal" ? { mode, people: inn } : mode === "adjust" ? { mode, people: inn, values: nums(parseMoney) }
        : mode === "items" ? { mode, items: items.filter((i) => i.name || i.amount).map((i): SplitItem => ({ name: i.name.trim(), amount: parseMoney(i.amount) ?? 0, people: i.people })) }
        : { mode, values: nums(mode === "shares" ? (x) => (/^\d{1,4}(\.\d{1,2})?$/.test(x) ? Number(x) : null) : parseMoney) };
      return { split: s, shares: computeShares(total, s), problem: "" };
    } catch (x) { return { split: null, shares: {} as Amounts, problem: (x as Error).message }; }
  }, [total, mode, inn, vals, items, pool, nameOf]);
  const sum = pool.reduce((s, p) => s + (parseMoney(vals[p] ?? "") ?? 0), 0);
  const itemSum = items.reduce((s, i) => s + (parseMoney(i.amount) ?? 0), 0);
  const paidSum = payers.reduce((s, p) => s + (parseMoney(paid[p] ?? "") ?? 0), 0);

  const via = viaSet === undefined ? quick?.via ?? null : viaSet;
  const nobody = (mode === "equal" || mode === "adjust") && !inn.length; // has to be chosen every time
  /** Checks the draft. Opens whatever needs fixing and returns null if it isn't ready. */
  function build(): ExpenseInput | null {
    const stop = (t: string, s?: "payer" | "split") => { if (s) openSheet(s); toast(t); return null; };
    if (!total) return stop("Enter an amount.");
    if (!desc.trim()) return stop("Say what it was for.");
    if (nobody) return stop("Choose who to split this with.", "split");
    if (problem || !split) return stop(problem, "split");
    if (!payers.length) return stop("Choose who paid.", "payer");
    if (quick?.several && !handPaid) { setMany(true); return stop("Tick everyone who paid and type how much each.", "payer"); }
    if (payers.length > 1 && paidSum !== total) return stop("What people paid doesn't add up to the total.", "payer");
    const p: Amounts = payers.length === 1 ? { [payers[0]]: total } : Object.fromEntries(payers.map((x) => [x, parseMoney(paid[x] ?? "") ?? 0]).filter(([, v]) => v));
    if (new Set([...Object.keys(p), ...Object.keys(shares)]).size < 2) return stop("Add someone to split this with.", "split");
    try { if (!e && groupId) localStorage.setItem(LAST, groupId); } catch { /* private browsing */ }
    return { id: e?.id, version: e?.version, groupId, description: desc.trim(), category, currency, amount: total, date, payers: p, split, notes: notes.trim(), repeat, via, receipt };
  }
  async function onFile(ev: ChangeEvent<HTMLInputElement>) {
    const f = ev.target.files?.[0]; if (!f) return;
    try { setReceipt(await shrink(f)); } catch { toast("That photo couldn't be read. Try a JPG or PNG."); }
    ev.target.value = "";
  }
  const hasReceipt = receipt ? true : receipt === undefined && !!e?.hasReceipt;
  const found = pool.filter((p) => person(p).name.toLowerCase().includes(q.trim().toLowerCase()));
  const symbol = money(0, currency).replace(/[\d.,\s]/g, "");
  const all = !!group && inn.length === pool.length;
  const splitText = mode === "equal" ? (all ? `All ${pool.length}` : inn.length === 0 ? "Choose people" : inn.length === 1 ? (inn[0] === me ? "Only you" : `Only ${firstName(inn[0])}`) : inn.length === 2 ? `${inn.includes(me) ? "You" : firstName(inn[0])} and ${firstName(inn.find((p) => p !== me && (inn.includes(me) || p !== inn[0]))!)}` : `${inn.length} people`) : MODES.find((m) => m.id === mode)!.label;
  const each = mode === "equal" && total > 0 && inn.length > 1 ? `${money(Math.ceil(total / inn.length), currency)} each` : "";

  const details = <>
          <div className="two"><label className="field"><span>Date</span><input className="input" type="date" value={date} onChange={(x) => x.target.value && setDate(x.target.value)} /></label><label className="field"><span>Category</span><select className="input" value={category} onChange={(x) => setCategory(x.target.value as Category)}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label></div>
          <div className="two"><label className="field"><span>Currency</span><select className="input" value={currency} onChange={(x) => setCurrency(x.target.value as Currency)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label><label className="field"><span>Repeats</span><select className="input" value={repeat} onChange={(x) => setRepeat(x.target.value as Repeat)}><option value="none">Doesn't repeat</option><option value="weekly">Every week</option><option value="monthly">Every month</option><option value="yearly">Every year</option></select></label></div>
          <label className="field"><span>Notes</span><textarea className="input" maxLength={1000} value={notes} onChange={(x) => setNotes(x.target.value)} /></label>
          <div className="row">{hasReceipt && <img src={receipt || `${BASE}/api/receipt/${e!.id}?v=${e!.version}`} alt="Receipt" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10 }} />}<label className="btn sm" style={{ position: "relative" }}>{hasReceipt ? "Change receipt" : "Add receipt photo"}<input type="file" accept="image/*" onChange={onFile} style={{ position: "absolute", inset: 0, opacity: 0, width: "100%" }} /></label>{hasReceipt && <button className="link" onClick={() => setReceipt(null)}>Remove</button>}</div>
  </>;
  const sheets = <>
      {sheet === "payer" && <Sheet title="Who paid?" onClose={() => setSheet(null)}>
        {pool.length > 8 && <input className="input" type="search" placeholder="Search names" aria-label="Search names" value={q} onChange={(x) => setQ(x.target.value)} />}
        {found.map((p) => { const on = payers.includes(p); return <div key={p} className="item" style={{ minHeight: 56, padding: "8px 0" }}>
          <button className="row grow" role={many ? "checkbox" : "radio"} aria-checked={on} style={{ minHeight: 42 }} onClick={() => { if (many) setPayers(on ? payers.filter((x) => x !== p) : [...payers, p]); else { setPayers([p]); setSheet(null); } }}><Avatar id={p} size={34} /><span className="item-title grow">{nameOf(p)}</span>{(many || on) && <span className="tick"><Icon name="check" size={16} /></span>}</button>
          {many && on && payers.length > 1 && <input className="input mini" aria-label={`${nameOf(p)} paid`} inputMode="decimal" placeholder="0" value={paid[p] ?? ""} onChange={(x) => setPaid({ ...paid, [p]: x.target.value })} />}</div>; })}
        {many ? <>{payers.length > 1 && total > 0 && <p className={`small ${paidSum === total ? "soft" : "owe"}`} style={{ marginTop: 10 }}>{paidSum === total ? "Adds up." : `${money(Math.abs(total - paidSum), currency)} ${paidSum < total ? "left to account for" : "too much"}`}</p>}<button className="btn dark wide" style={{ marginTop: 16 }} onClick={() => setSheet(null)}>Done</button></> : <button className="link" style={{ marginTop: 8 }} onClick={() => setMany(true)}>More than one person paid</button>}
      </Sheet>}
      {sheet === "more" && <Sheet title="More" onClose={() => setSheet(null)}><div className="stack">{details}<button className="btn dark wide" onClick={() => setSheet(null)}>Done</button></div></Sheet>}
      {sheet === "split" && <Sheet title="Split" onClose={() => setSheet(null)}>
          <div className="qa-chips three" role="group" aria-label="How to split">{MODES.map((m) => <button key={m.id} className="chip" aria-pressed={mode === m.id} onClick={() => chooseMode(m.id)}>{m.label}</button>)}</div>
          <p className="small soft" style={{ margin: "10px 0 2px" }}>{MODES.find((m) => m.id === mode)!.hint}</p>
          {(mode === "equal" || mode === "adjust") && <div className="row between"><span className="small soft">{inn.length} of {pool.length} ticked</span><button className="link" onClick={() => { setRun(true); setInn(inn.length === pool.length ? [] : pool); }}>{inn.length === pool.length ? "Untick all" : "Tick all"}</button></div>}
          {mode !== "items" && pool.length > 8 && <input className="input" type="search" placeholder="Search names" aria-label="Search names" style={{ marginTop: 8 }} value={q} onChange={(x) => setQ(x.target.value)} />}
          {mode !== "items" && found.map((p, i) => { const ticks = mode === "equal" || mode === "adjust", on = inn.includes(p); return (
            <div key={p} className="item" style={{ minHeight: 58, padding: "8px 0" }}>
              {ticks ? <button role="checkbox" aria-checked={on} className="row grow" style={{ minHeight: 42 }} onClick={() => { setRun(false); setInn(on ? inn.filter((x) => x !== p) : [...inn, p]); }}><span className="tick" style={inARow ? { animationDelay: `${Math.min(i, 12) * 35}ms` } : undefined}><Icon name="check" size={16} /></span><span className="item-title grow">{nameOf(p)}</span></button> : <span className="item-title grow">{nameOf(p)}</span>}
              {mode !== "exact" && !!shares[p] && <span className="amount small">{money(shares[p] ?? 0, currency)}</span>}
              {mode !== "equal" && (mode !== "adjust" || on) && <input className="input mini" style={mode === "exact" ? undefined : { width: 76 }} aria-label={`${nameOf(p)}, ${mode === "percent" ? "percent" : mode === "shares" ? "shares" : mode === "adjust" ? "extra amount" : "amount"}`} inputMode="decimal" placeholder={mode === "percent" ? "%" : mode === "adjust" ? "+0" : "0"} value={vals[p] ?? ""} onChange={(x) => setVals({ ...vals, [p]: x.target.value })} />}
            </div>); })}
          {mode === "items" && <div className="stack" style={{ marginTop: 10 }}>
            {items.map((it, i) => <div key={i} className="stack" style={{ gap: 8, paddingBottom: 12, borderBottom: "1px solid var(--line)" }}>
              <div className="row" style={{ gap: 8 }}><input className="input grow" aria-label={`Item ${i + 1}`} placeholder="Item" maxLength={60} value={it.name} onChange={(x) => setItems(items.map((t, j) => j === i ? { ...t, name: x.target.value } : t))} /><input className="input num" style={{ width: 100 }} aria-label={`Price of item ${i + 1}`} inputMode="decimal" placeholder="0" value={it.amount} onChange={(x) => setItems(items.map((t, j) => j === i ? { ...t, amount: x.target.value } : t))} /><button className="icon-btn" style={{ minWidth: 36, justifyContent: "center" }} aria-label={`Remove item ${i + 1}`} onClick={() => setItems(items.filter((_, j) => j !== i))}><Icon name="close" size={18} /></button></div>
              <button className="link" style={{ minHeight: 32 }} aria-expanded={who === i} onClick={() => setWho(who === i ? null : i)}>{it.people.length ? it.people.map((p) => p === me ? "You" : firstName(p)).join(", ") : "Who had this?"}</button>
              {who === i && <div className="wrap">{pool.map((p) => <button key={p} className="chip" aria-pressed={it.people.includes(p)} onClick={() => setItems(items.map((t, j) => j === i ? { ...t, people: t.people.includes(p) ? t.people.filter((x) => x !== p) : [...t.people, p] } : t))}>{p === me ? "You" : firstName(p)}</button>)}</div>}</div>)}
            <button className="btn sm" style={{ justifySelf: "start" }} onClick={() => setItems([...items, { name: "", amount: "", people: [] }])}>Add item</button>
            {total > itemSum && itemSum > 0 && <p className="small soft">{money(total - itemSum, currency)} of tax, tip and other charges spreads in proportion.</p>}
            {Object.entries(shares).map(([p, v]) => <div key={p} className="row between"><span>{nameOf(+p)}</span><span className="amount">{money(v, currency)}</span></div>)}
          </div>}
          {mode === "exact" && total > 0 && <p className={`small ${sum === total ? "soft" : "owe"}`} style={{ marginTop: 10 }}>{sum === total ? "Adds up." : `${money(Math.abs(total - sum), currency)} ${sum < total ? "left to assign" : "too much"}`}</p>}
          {mode === "percent" && <p className={`small ${sum === 10000 ? "soft" : "owe"}`} style={{ marginTop: 10 }}>{sum / 100}% of 100%</p>}
        <div className="m-done" style={{ bottom: "calc(-24px - env(safe-area-inset-bottom))", background: "var(--paper)", padding: "12px 0 calc(24px + env(safe-area-inset-bottom))", marginBottom: "calc(-24px - env(safe-area-inset-bottom))" }}><button className="btn dark wide" onClick={() => setSheet(null)}>Done</button></div>
      </Sheet>}
  </>;
  const payerText = payers.length > 1 ? `${payers.length} people` : payers.length ? (payers[0] === me ? "You" : firstName(payers[0])) : "Choose";
  return { e, line, setLine, quick, desc, setDesc, amt, setAmt, category, setCategory, currency, total, groupId, pickGroup, openGroups: open, payerText, splitText, via, setVia, nobody, each, openSheet, openMore: () => setSheet("more"), closeSheet: () => setSheet(null), details, sheets, build };
}
