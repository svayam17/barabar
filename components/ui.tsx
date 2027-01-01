"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { Currency, Expense, PersonId } from "@/lib/types";
import { money, shortDate, viaLabel } from "@/lib/format";
import { justArrived, useApp } from "./store";
import { Menu, MenuItem, MenuRule, Roll } from "./motion";
import { RowActions } from "./DeleteSheet";

const PATHS: Record<string, string> = {
  swap: "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4", up: "M12 20V4M5.5 10.5 12 4l6.5 6.5", next: "M9 5l7 7-7 7", dots: "M5 12h.01M12 12h.01M19 12h.01", person: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5c.6-4 3.600-6 7.500-6s6.900 2 7.500 6",
  home: "M3 11.5 12 4l9 7.5M5.5 10v10h13V10", groups: "M4 5h7v7H4zM13 12h7v7h-7zM14 5h6v4h-6zM4 15h6v4H4z",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-4 3-6 6.500-6s6.100 2 6.500 6M16 4.500a3.200 3.200 0 0 1 0 6M18 14.500c2 .800 3.200 2.600 3.500 5.500",
  activity: "M12 3a9 9 0 1 0 9 9M12 7v5l3.500 2M16 3.500l4.500 1-1 4.500", plus: "M12 5v14M5 12h14", back: "M15 5l-7 7 7 7",
  chart: "M4 20V10M10 20V4M16 20v-7M21 20H3", edit: "M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19zM14 6.500l3.500 3.500", check: "M5 12.500l4.500 4.500L19 7.500", close: "M6 6l12 12M18 6 6 18", search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.500 15.500 20 20",
};
export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "dots" ? 3 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}
const TINTS = [["#2f55ff", "#fff"], ["#111", "#fff"], ["#ffc81a", "#111"], ["#c9d9fb", "#111"], ["#cf2a1d", "#fff"], ["#dcdcd8", "#111"]];
export function Avatar({ id, size = 40 }: { id: PersonId; size?: number }) {
  const { person } = useApp();
  const words = person(id).name.replace(/\./g, "").split(" ");
  const [bg, fg] = TINTS[id % TINTS.length];
  return <span className="avatar" aria-hidden="true" style={{ width: size, height: size, background: bg, color: fg, fontSize: size * 0.36 }}>{words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)}</span>;
}
/** tone "owed" is blue, "owe" is red, "auto" follows the sign (positive = owed to you). Always shows the absolute value. */
export function Money({ amount, currency = "INR", tone }: { amount: number; currency?: Currency; tone?: "owe" | "owed" | "auto" }) {
  const t = tone === "auto" ? (amount > 0 ? "owed" : amount < 0 ? "owe" : "") : tone ?? "";
  return <span className={`amount ${t}`}>{money(Math.abs(amount), currency)}</span>;
}
/** A large amount in a half-width box, smaller when it is long. */
export function Big({ children }: { children: string }) {
  const [up, setUp] = useState(false); // starts at zeros and rolls up to the amount
  useEffect(() => { const t = requestAnimationFrame(() => setUp(true)); return () => cancelAnimationFrame(t); }, []);
  return <span className="big" data-long={children.length > 10}><Roll value={up ? children : children.replace(/[1-9]/g, "0")} /></span>;
}
export function Header({ title, italic, back = true, action }: { title: string; italic?: string; back?: boolean; action?: ReactNode }) {
  const app = useApp();
  return (
    <header className="head">
      <div className="head-bar">{back ? <button className="icon-btn" onClick={app.back} data-back="" aria-label="Back"><Icon name="back" /></button> : <span />}<span className="mini" aria-hidden="true">{title} {italic?.replace(/\.$/, "")}</span><span className="row" style={{ gap: 8 }}>{action}<Dots /></span></div>
      <h1 className="title">{title}{italic && <em>{italic}</em>}</h1>
    </header>
  );
}
export function Section({ title, dot = "blue", action, children }: { title: string; dot?: "blue" | "red" | "yellow" | "black"; action?: ReactNode; children: ReactNode }) {
  return <section className="section"><div className="section-head"><h2 className="section-title"><span className={`petal ${dot}`} />{title}</h2>{action}</div>{children}</section>;
}
export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return <div className="empty"><h3>{title}</h3>{text && <p className="soft">{text}</p>}{action}</div>;
}
/** What an expense means for one person: positive when they're owed. */
export const netFor = (e: Expense, id: PersonId) => (e.payers[id] ?? 0) - (e.shares[id] ?? 0);

export function ExpenseRow({ e, showGroup, showDate = true }: { e: Expense; showGroup?: boolean; showDate?: boolean }) {
  const { me, go, firstName, state } = useApp();
  const payers = Object.keys(e.payers).map(Number), net = netFor(e, me);
  const short = (id: number) => (id === me ? "You" : firstName(id));
  const to = Number(Object.keys(e.shares)[0]), pay = e.kind === "settlement";
  const sub = [pay ? "Settled up" : `${payers.length > 1 ? `${payers.length} people` : short(payers[0])} paid ${money(e.amount, e.currency)}${e.via ? ` by ${viaLabel[e.via]}` : ""}`,
    showDate && dayLabel(e.date, state.today), showGroup && state.groups.find((g) => g.id === e.groupId)?.name].filter(Boolean).join(", ");
  const title = pay ? `${short(payers[0])} paid ${to === me ? "you" : firstName(to)}` : e.description;
  const [more, setMore] = useState(false);
  const [fresh] = useState(() => justArrived(e.id));
  return (
    <div className={`line${fresh ? " fresh" : ""}`} data-row={e.id}>
    <button className="item" onClick={() => go({ name: "expense", id: e.id })}>
      <span className="grow"><span className="item-title" style={{ display: "block" }}>{title}</span>{e.notes && <span className="item-note">{e.notes}</span>}<span className="item-sub" style={{ display: "block" }}>{sub}</span></span>
      <span className="right">
        {pay ? <Money amount={e.amount} currency={e.currency} />
          : net === 0 ? <span className="small soft">{e.shares[me] || e.payers[me] ? "even" : "not you"}</span>
          : <><Money amount={net} currency={e.currency} tone="auto" /><span className="small soft" style={{ display: "block" }}>{net > 0 ? "you lent" : "you owe"}</span></>}
      </span>
    </button>
      {e.createdBy === me && !e.deleted && <button className="line-more" aria-label={`Edit or delete ${title}`} onClick={() => setMore(true)}><Icon name="dots" size={22} /></button>}
      {more && <RowActions e={e} title={title} onClose={() => setMore(false)} />}
    </div>
  );
}
/** iPhones only open the keyboard during a tap, so focus the add screen's line right away, before it has slid into view. */
export function holdKeyboard() {
  const r = document.getElementById("record");
  if (r) { r.inert = false; document.getElementById("quick-line")?.focus({ preventScroll: true }); }
}
/** "Today", "Yesterday" or the date. */
export function dayLabel(d: string, today: string) {
  const days = Math.round((Date.parse(today) - Date.parse(d)) / 86400000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : d.slice(0, 4) === today.slice(0, 4) ? shortDate(d) : `${shortDate(d)} ${d.slice(0, 4)}`;
}
/** Where to go. Takes the place of a tab bar. */
export function Dots() {
  const { go, view } = useApp();
  const [open, setOpen] = useState(false);
  const item = (name: "home" | "groups" | "people" | "activity" | "insights" | "settle" | "you", icon: string, label: string) => <MenuItem icon={icon} checked={view.name === name} onClick={() => go({ name })}>{label}</MenuItem>;
  return (
    <span style={{ position: "relative" }}>
      <button className="icon-btn" style={{ justifyContent: "flex-end" }} aria-label="Menu" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="dots" size={26} /></button>
      <Menu open={open} onClose={() => setOpen(false)} label="Menu">
        {item("home", "home", "Home")}{item("groups", "groups", "Groups")}{item("people", "people", "People")}{item("activity", "activity", "Activity")}{item("insights", "chart", "Insights")}
        <MenuRule />{item("settle", "swap", "Settle up")}{item("you", "person", "Your account")}
      </Menu>
    </span>
  );
}
export { Sheet } from "./motion";
