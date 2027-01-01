"use client";
import { useEffect, useRef, type ReactNode } from "react";
import type { Currency, Expense, PersonId } from "@/lib/types";
import { money, shortDate } from "@/lib/format";
import { useApp } from "./store";

const PATHS: Record<string, string> = {
  home: "M3 11.5 12 4l9 7.5M5.5 10v10h13V10", groups: "M4 5h7v7H4zM13 12h7v7h-7zM14 5h6v4h-6zM4 15h6v4H4z",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-4 3-6 6.500-6s6.100 2 6.500 6M16 4.500a3.200 3.200 0 0 1 0 6M18 14.500c2 .800 3.200 2.600 3.500 5.500",
  activity: "M12 3a9 9 0 1 0 9 9M12 7v5l3.500 2M16 3.500l4.500 1-1 4.500", plus: "M12 5v14M5 12h14", back: "M15 5l-7 7 7 7",
  chart: "M4 20V10M10 20V4M16 20v-7M21 20H3", edit: "M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19zM14 6.500l3.500 3.500", check: "M5 12.500l4.500 4.500L19 7.500", close: "M6 6l12 12M18 6 6 18", search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13ZM15.500 15.500 20 20",
};
export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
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
export function Header({ title, italic, back, action }: { title: string; italic?: string; back?: boolean; action?: ReactNode }) {
  const app = useApp();
  return (
    <header className="head">
      {(back || action) && <div className="head-bar">{back ? <button className="icon-btn" onClick={app.back} aria-label="Back"><Icon name="back" /></button> : <span />}{action}</div>}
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

export function ExpenseRow({ e, showGroup }: { e: Expense; showGroup?: boolean }) {
  const { me, go, nameOf, firstName, state } = useApp();
  const [day, mon] = shortDate(e.date).split(" ");
  const payers = Object.keys(e.payers).map(Number), net = netFor(e, me);
  const group = showGroup && state.groups.find((g) => g.id === e.groupId)?.name;
  const short = (id: number) => (id === me ? "You" : firstName(id));
  const to = Number(Object.keys(e.shares)[0]);
  return (
    <button className="item" onClick={() => go({ name: "expense", id: e.id })}>
      <span className="datebox"><b>{day}</b>{mon}</span>
      <span className="grow">
        <span className="item-title ellipsis" style={{ display: "block" }}>{e.kind === "settlement" ? `${short(payers[0])} paid ${to === me ? "you" : firstName(to)}` : e.description}</span>
        <span className="item-sub ellipsis" style={{ display: "block" }}>
          {e.kind === "settlement" ? "Settled up" : `${payers.length > 1 ? `${payers.length} people` : nameOf(payers[0])} paid ${money(e.amount, e.currency)}`}{group ? `, ${group}` : ""}
        </span>
      </span>
      <span className="right">
        {e.kind === "settlement" ? <Money amount={e.amount} currency={e.currency} />
          : net === 0 ? <span className="small soft">{e.shares[me] || e.payers[me] ? "even" : "not involved"}</span>
          : <><span className="small soft" style={{ display: "block" }}>{net > 0 ? "you lent" : "you owe"}</span><Money amount={net} currency={e.currency} tone="auto" /></>}
      </span>
    </button>
  );
}
/** iPhones only open the keyboard straight after a tap, so hold it open until the amount box is on screen. */
export function holdKeyboard() {
  const i = document.createElement("input");
  i.inputMode = "decimal"; i.setAttribute("aria-hidden", "true"); i.tabIndex = -1;
  i.style.cssText = "position:fixed;top:40%;left:0;opacity:0;height:0;border:0;font-size:16px";
  document.body.appendChild(i); i.focus({ preventScroll: true });
  setTimeout(() => i.remove(), 700);
}
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (ev: KeyboardEvent) => ev.key === "Escape" && onClose();
    document.addEventListener("keydown", key); document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; before?.focus(); };
  }, []); // eslint-disable-line
  return (
    <div className="scrim" onClick={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="row between" style={{ marginBottom: 12 }}><h2 className="serif" style={{ fontSize: 30, lineHeight: 1.1 }}>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close" style={{ justifyContent: "flex-end" }}><Icon name="close" /></button></div>
        {children}
      </div>
    </div>
  );
}
