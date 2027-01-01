"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { money } from "@/lib/format";
import type { ExpenseInput } from "@/lib/types";
import { useApp, useSendKey, type View } from "./store";
import { Icon, holdKeyboard } from "./ui";
import { Ring } from "./motion";
import { petals } from "./petals";
import Record from "./Record";
import { PAPER, SKY, SKY_LOW, Tint } from "./Tint";

const PULL = 72; // how far to pull before letting go opens the add screen

/** Paper on sky. Every screen is on the paper; pull it up and the add screen is underneath. */
export default function Stage({ base, dock, children }: { base: View; dock: boolean; children: ReactNode }) {
  const { view, cameBack, swiped, go, back, run, toast } = useApp();
  const open = view.name === "expenseForm" && !view.id;
  // While a save is on its way its draft must survive, even if you move to another screen.
  const [held, setHeld] = useState<{ groupId?: string; withPerson?: number } | null>(null);
  const add = held ?? (open ? { groupId: view.groupId, withPerson: view.withPerson } : base.name === "group" ? { groupId: base.id } : base.name === "person" ? { withPerson: base.id } : {});
  const [nonce, setNonce] = useState(0), [ready, setReady] = useState(false);
  const [note, setNote] = useState<{ done: boolean; text: string } | null>(null);
  const paper = useRef<HTMLDivElement>(null), dockRef = useRef<HTMLButtonElement>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const where = JSON.stringify(base);
  // Going back returns to where you had scrolled; going forward starts at the top. Either way the heading takes the focus.
  const spots = useRef(new Map<string, number>()), first = useRef(true);
  const shown = useRef<{ el: HTMLElement; where: string } | null>(null), screen = useRef<HTMLElement>(null);
  const how = useRef({ where: "", slide: "" });
  if (how.current.where !== where) how.current = { where, slide: !how.current.where || swiped ? "" : cameBack ? "pop" : "push" };
  const slide = how.current.slide;
  useLayoutEffect(() => {
    const sheet = paper.current!, old = shown.current;
    sheet.scrollTo(0, cameBack ? spots.current.get(where) ?? 0 : 0);
    sheet.toggleAttribute("data-scrolled", sheet.scrollTop > 58);
    shown.current = { el: screen.current!, where };
    sheet.querySelectorAll(":scope > .leaving").forEach((x) => x.remove());
    if (old && old.el !== screen.current && slide && !open && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // The screen being left is out of the page already; put it back for a moment so both can move together.
      const box = document.createElement("div"), at = spots.current.get(old.where) ?? 0;
      box.className = `leaving ${slide}`; box.inert = true; box.setAttribute("aria-hidden", "true");
      for (const x of old.el.querySelectorAll("[id]")) x.removeAttribute("id");
      if (at > 58) box.setAttribute("data-scrolled", "");
      box.style.top = `${sheet.scrollTop}px`; box.style.height = `${sheet.clientHeight}px`;
      old.el.classList.remove("push", "pop"); box.append(old.el); sheet.prepend(box); box.scrollTop = at;
      setTimeout(() => box.remove(), 640);
    }
    if (first.current) { first.current = false; return; }
    const h = paper.current?.querySelector("h1");
    if (h && !open) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  }, [where]); // eslint-disable-line

  const saving = useRef(false); // a ref, so a second tap in the same instant is caught too
  const lift = () => { if (saving.current) return toast("Still saving the last one."); holdKeyboard(); go({ name: "expenseForm", ...add }); };
  const latest = useRef(lift); latest.current = lift;
  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    let y0 = 0, t0 = 0, dy = 0, moved = false;
    const start = (e: TouchEvent) => { y0 = e.touches[0].clientY; t0 = e.timeStamp; dy = 0; moved = false; };
    const move = (e: TouchEvent) => {
      e.preventDefault();
      dy = Math.max(0, y0 - e.touches[0].clientY);
      const p = paper.current!;
      if (dy > 6) moved = true;
      if (!moved) return;
      const far = dy < 140 ? dy : 140 + (dy - 140) * 0.45; // gets heavier the further it goes
      p.style.transition = "none"; p.style.transform = `translate3d(0,${-far}px,0)`; p.style.filter = `blur(${Math.min(6, far / 26)}px)`;
      setReady(dy > PULL);
    };
    const end = (e: TouchEvent) => {
      const p = paper.current!;
      if (moved) {
        e.preventDefault(); // no tap as well
        void p.offsetHeight; p.style.transition = ""; p.style.transform = ""; p.style.filter = "";
        const slip = dy < 24; // a tap that wobbled
        if (e.type === "touchend" && (slip || dy > PULL || (dy > 24 && dy / (e.timeStamp - t0) > 0.5))) latest.current();
      }
      setReady(false);
    };
    el.addEventListener("touchstart", start, { passive: true }); el.addEventListener("touchmove", move, { passive: false }); el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
    return () => { el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move); el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end); };
  }, [dock]);

  function fly() {
    const line = document.querySelector<HTMLElement>("#record .m-typed"), to = dockRef.current;
    if (!line || !to || !line.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const a = line.getBoundingClientRect(), copy = document.createElement("span"), look = getComputedStyle(line);
    copy.textContent = line.textContent; copy.setAttribute("aria-hidden", "true");
    copy.style.cssText = `position:fixed;z-index:62;left:${a.left}px;top:${a.top}px;white-space:pre;pointer-events:none;color:#fff;font-family:${look.fontFamily};font-size:${look.fontSize};font-weight:${look.fontWeight};line-height:${look.lineHeight};letter-spacing:${look.letterSpacing};will-change:transform`;
    document.body.append(copy);
    const y = innerHeight - 46 - (a.top + a.height / 2), x = innerWidth / 2 - (a.left + a.width / 2);
    copy.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${x * 0.4}px,-16px) scale(1.04)`, opacity: 1, offset: 0.22, easing: "cubic-bezier(.5,0,.3,1)" }, { transform: `translate(${x}px,${y}px) scale(.24)`, opacity: 0.2 }], { duration: 560, fill: "forwards" });
    setTimeout(() => copy.remove(), 560);
  }
  const send = useSendKey();
  async function save(expense: ExpenseInput) {
    if (saving.current) return;
    saving.current = true;
    clearTimeout(timer.current);
    setHeld(add);
    fly();
    setNote({ done: false, text: `${money(expense.amount, expense.currency)} for ${expense.description}` });
    const settled = new Promise((ok) => setTimeout(ok, 520)); // let the paper land before anything else moves
    back();
    const ok = await run({ type: "saveExpense", expense: { ...expense, key: send.keyFor(expense) } }, 520);
    await settled;
    saving.current = false;
    if (ok) {
      setHeld(null);
      send.done(); setNonce((n) => n + 1);
      const at = dockRef.current?.getBoundingClientRect();
      if (at) petals({ x: at.x + at.width / 2, y: at.y + 34 }, 12, 0.55);
      setNote({ done: true, text: `Added ${money(expense.amount, expense.currency)} for ${expense.description}` });
      timer.current = setTimeout(() => setNote(null), 2600);
    } else { setNote(null); go({ name: "expenseForm", ...add }); } // the draft is still there, and held until the add screen is open again
  }
  // Putting the add screen away without saving clears it, so nothing chosen earlier slips into the next expense.
  const was = useRef(open);
  useEffect(() => {
    const closed = was.current && !open;
    was.current = open;
    if (open) { setHeld(null); if (note?.done) setNote(null); }
    if (closed) dockRef.current?.focus({ preventScroll: true });
    if (!closed || saving.current) return;
    const t = setTimeout(() => setNonce((n) => n + 1), 380);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line

  return (<>
    <Tint top={open ? SKY : PAPER} bottom={open || dock ? SKY_LOW : PAPER} />
    <div className={`stage${open ? " open" : ""}${dock ? "" : " full"}`} onScroll={(e) => { if (e.target === e.currentTarget) e.currentTarget.scrollTop = 0; }}>
      <span className="drift a" aria-hidden="true" /><span className="drift b" aria-hidden="true" /><span className="drift c" aria-hidden="true" /><span className="drift d" aria-hidden="true" /><span className="drift e" aria-hidden="true" /><span className="drift f" aria-hidden="true" />
      <Record key={`${nonce}|${JSON.stringify(add)}`} open={open} {...add} onSave={save} />
      <button ref={dockRef} className="dock" onClick={lift} aria-label="Add expense" inert={open || !dock}>
        {note ? <span className="dock-in" key="note"><Ring done={note.done} /><span className="ellipsis">{note.text}</span></span>
          : <span className="dock-in" key="idle"><span className={`dock-arrow${ready ? " ready" : ""}`}><Icon name="up" size={22} /></span><span>{ready ? "Let go to add" : "Swipe up to add"}</span></span>}
      </button>
      <span className="unseen" role="status">{note?.done ? note.text : ""}</span>
      <div className="paper" ref={paper} inert={open} onScroll={(e) => { const p = e.currentTarget; spots.current.set(where, p.scrollTop); p.toggleAttribute("data-scrolled", p.scrollTop > 58); }}><main ref={screen} className={`screen ${slide}`} key={where}>{children}</main></div>
    </div>
  </>);
}
