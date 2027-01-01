"use client";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./ui";

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- rolling text ----
interface Slot { box: HTMLSpanElement; ink: HTMLSpanElement; char: string }

/** Text whose characters roll when they change. Positions count from the right, so the paise stay where they are. */
export function Roll({ value, className = "" }: { value: string; className?: string }) {
  const track = useRef<HTMLSpanElement>(null);
  const slots = useRef<Slot[]>([]); // index 0 is the last character
  const ghosts = useRef<HTMLElement[]>([]);
  useLayoutEffect(() => {
    const host = track.current!, old = slots.current, next = Array.from(value).reverse();
    const move = old.length > 0 && !still();
    for (const g of ghosts.current) g.remove();
    ghosts.current = [];
    const was = move ? old.map((s) => s.box.getBoundingClientRect()) : [];
    const gone: { char: string; at: DOMRect; slot: number }[] = [], fresh: number[] = [];
    for (let i = 0; i < Math.max(old.length, next.length); i++) {
      const s = old[i], char = next[i];
      if (s && s.char === char) continue;
      if (s && move) gone.push({ char: s.char, at: was[i], slot: i });
      if (char === undefined) { s.box.remove(); continue; }
      if (s) { s.ink.getAnimations?.().forEach((a) => a.cancel()); s.ink.textContent = s.char = char; }
      else {
        const box = document.createElement("span"), ink = document.createElement("span");
        box.className = "m-slot"; ink.className = "m-ink"; ink.textContent = char; box.append(ink);
        host.prepend(box); old[i] = { box, ink, char };
      }
      fresh.push(i);
    }
    old.length = next.length;
    if (!move || !(gone.length || fresh.length) || !host.animate) return;

    // Everything is in its new place now; slide what stayed from where it was.
    const now = old.map((s) => s.box.getBoundingClientRect()), base = host.getBoundingClientRect();
    old.forEach((s, i) => {
      const dx = was[i] && !fresh.includes(i) ? was[i].left - now[i].left : 0;
      s.box.getAnimations?.().forEach((a) => a.cancel());
      if (Math.abs(dx) > 0.5) s.box.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 360, easing: "cubic-bezier(.3,1.15,.4,1)" });
    });
    const order = [...new Set([...fresh, ...gone.map((g) => g.slot)])].sort((a, b) => b - a);
    const wait = (i: number) => Math.min(order.indexOf(i), 8) * 35;
    for (const i of fresh) old[i].ink.animate([
      { transform: "translateY(.55em)", filter: "blur(.13em)", opacity: 0 }, { opacity: 1, offset: 0.55 }, { transform: "none", filter: "blur(0)", opacity: 1 },
    ], { duration: 420, delay: wait(i), easing: "cubic-bezier(.3,1.4,.5,1)", fill: "backwards" });
    for (const g of gone) {
      const el = document.createElement("span");
      el.className = "m-ghost"; el.textContent = g.char;
      el.style.left = `${g.at.left - base.left}px`; el.style.top = `${g.at.top - base.top}px`;
      host.append(el); ghosts.current.push(el);
      const a = el.animate([{ transform: "none", filter: "blur(0)", opacity: 1 }, { transform: "translateY(-.5em)", filter: "blur(.13em)", opacity: 0 }],
        { duration: 260, delay: wait(g.slot), easing: "cubic-bezier(.4,0,.8,.6)", fill: "both" });
      a.onfinish = () => el.remove();
    }
  }, [value]);
  return <span className={`m-roll ${className}`}><span className="m-read">{value}</span><span ref={track} className="m-track" aria-hidden="true" /></span>;
}

// ---- typed text ----
function Letter({ char, arrive, wait }: { char: string; arrive: boolean; wait: number }) {
  const [style] = useState(() => (arrive ? { animationDelay: `${wait}ms` } : null)); // decided once, when the letter appears
  return <span className={style ? "m-letter m-arrive" : "m-letter"} style={style ?? undefined}>{char}</span>;
}
// Whole visible letters, so Hindi vowel signs and emoji aren't pulled apart.
const letters = (t: string) => (typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(t)].map((x) => x.segment) : Array.from(t));
/** Draws text exactly as an input would, with new letters blurring in. Sits on top of the real, transparent input. */
export function Typed({ text, className = "" }: { text: string; className?: string }) {
  const before = useRef<number | null>(null);
  const chars = letters(text), had = before.current;
  useLayoutEffect(() => { before.current = chars.length; });
  return <span className={`m-typed ${className}`} aria-hidden="true">{chars.map((c, i) => <Letter key={i} char={c} arrive={had !== null && i >= had} wait={had === null ? 0 : Math.min(Math.max(0, i - had), 10) * 18} />)}</span>;
}

// ---- bottom sheet ----
const openSheets: object[] = []; // the last one is on top
const opensKeyboard = (el: Element) => el.matches("textarea, [contenteditable=true], input:not([type=checkbox], [type=radio], [type=button], [type=file], [type=range])");

/** Plays the way out on a copy, so a sheet leaves the same way however it was closed. */
function leave(scrim: HTMLElement): HTMLElement | null {
  if (still() || !scrim.isConnected || !scrim.animate) return null;
  const panel = scrim.querySelector<HTMLElement>(".m-panel")!, shade = scrim.querySelector<HTMLElement>(".m-shade")!;
  const from = getComputedStyle(panel).transform, dim = getComputedStyle(shade).opacity;
  const copy = scrim.cloneNode(true) as HTMLElement;
  copy.classList.add("m-leaving"); copy.setAttribute("aria-hidden", "true"); copy.setAttribute("inert", "");
  for (const el of copy.querySelectorAll("[id], [role], [aria-label]")) for (const a of ["id", "role", "aria-label"]) el.removeAttribute(a);
  const fields = "input:not([type=file]), textarea, select", live = scrim.querySelectorAll<HTMLInputElement>(fields);
  copy.querySelectorAll<HTMLInputElement>(fields).forEach((el, i) => { el.value = live[i].value; });
  document.body.append(copy);
  copy.querySelector(".m-scroll")!.scrollTop = scrim.querySelector(".m-scroll")!.scrollTop;
  copy.querySelector(".m-shade")!.animate([{ opacity: dim }, { opacity: 0 }], { duration: 240, easing: "ease-out", fill: "forwards" });
  copy.querySelector(".m-panel")!.animate([{ transform: from === "none" ? "translateY(0)" : from }, { transform: "translateY(102%)" }], { duration: 240, easing: "cubic-bezier(.4,0,.9,.7)", fill: "forwards" });
  setTimeout(() => copy.remove(), 250);
  return copy;
}

export function Sheet({ title, onClose, children, tall, action }: { title: string; onClose: () => void; children: ReactNode; tall?: boolean; action?: ReactNode }) {
  const scrim = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), copy = useRef<HTMLElement | null>(null);
  const close = useRef(onClose);
  const drag = useRef<{ id: number; y: number; dy: number; lastY: number; lastT: number; speed: number; on: boolean } | null>(null);
  useLayoutEffect(() => { close.current = onClose; });

  useLayoutEffect(() => {
    copy.current?.remove(); // development mode mounts twice
    const el = scrim.current!, me = {}, before = document.activeElement as HTMLElement | null;
    openSheets.push(me);
    document.body.style.overflow = "hidden"; document.body.classList.add("sheet-up");
    panel.current!.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (openSheets[openSheets.length - 1] !== me) return;
      if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); close.current(); }
      if (e.key !== "Tab") return;
      const stops = [...panel.current!.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")].filter((x) => !(x as HTMLButtonElement).disabled && x.tabIndex >= 0 && x.getClientRects().length);
      const at = document.activeElement, first = stops[0], last = stops[stops.length - 1];
      if (!first) e.preventDefault();
      else if (e.shiftKey && (at === first || at === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    // Stay above the phone's keyboard.
    const v = window.visualViewport;
    const fit = () => {
      const up = !!v && v.scale === 1 && window.innerHeight - v.height > 80;
      el.classList.toggle("m-typing", up);
      el.style.top = up ? `${v!.offsetTop}px` : ""; el.style.height = up ? `${v!.height}px` : "";
    };
    fit(); v?.addEventListener("resize", fit); v?.addEventListener("scroll", fit);
    return () => {
      copy.current = leave(el);
      document.removeEventListener("keydown", key); v?.removeEventListener("resize", fit); v?.removeEventListener("scroll", fit);
      openSheets.splice(openSheets.indexOf(me), 1);
      if (!openSheets.length) { document.body.style.overflow = ""; document.body.classList.remove("sheet-up"); }
      if (before?.isConnected && !opensKeyboard(before)) before.focus({ preventScroll: true });
    };
  }, []);

  const place = (dy: number) => {
    const p = panel.current!, shade = scrim.current!.querySelector<HTMLElement>(".m-shade")!;
    p.style.transform = `translateY(${dy > 0 ? dy : dy * 0.12}px)`;
    shade.style.opacity = String(1 - Math.max(0, dy) / p.offsetHeight);
  };
  const settle = () => {
    const p = panel.current, shade = scrim.current?.querySelector<HTMLElement>(".m-shade");
    if (!p || !shade) return;
    p.classList.add("m-back"); shade.classList.add("m-back"); p.style.transform = ""; shade.style.opacity = "";
    setTimeout(() => { p.classList.remove("m-back"); shade.classList.remove("m-back"); }, 380);
  };
  const down = (e: ReactPointerEvent) => {
    if (e.button || (e.target as Element).closest("button, a, input, select")) return;
    drag.current = { id: e.pointerId, y: e.clientY, dy: 0, lastY: e.clientY, lastT: e.timeStamp, speed: 0, on: false };
  };
  const moved = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(d.dy) < 4) return;
      d.on = true; e.currentTarget.setPointerCapture(e.pointerId); panel.current!.classList.add("m-held");
    }
    const dt = e.timeStamp - d.lastT;
    if (dt > 0) { d.speed = 0.6 * ((e.clientY - d.lastY) / dt) + 0.4 * d.speed; d.lastY = e.clientY; d.lastT = e.timeStamp; }
    place(d.dy);
  };
  const up = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.on) return;
    const flick = d.speed > 0.55 && d.dy > 20 && e.timeStamp - d.lastT < 80;
    if (e.type === "pointerup" && (d.dy > 110 || flick)) { close.current(); setTimeout(settle, 60); } // settles only if it was kept open
    else settle();
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="m-scrim" ref={scrim}>
      <div className="m-shade" onClick={() => close.current()} />
      <div className={`m-panel${tall ? " m-tall" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <div className="m-top" onPointerDown={down} onPointerMove={moved} onPointerUp={up} onPointerCancel={up}>
          <span className="m-grab" aria-hidden="true" />
          <div className="m-head"><h2>{title}</h2>{action ?? <button type="button" className="icon-btn" onClick={() => close.current()} aria-label="Close" style={{ justifyContent: "flex-end" }}><Icon name="close" /></button>}</div>
        </div>
        <div className="m-scroll">{children}</div>
      </div>
    </div>, document.body);
}

// ---- menu ----
const Dismiss = createContext<() => void>(() => {});

/** Opens from the top right of its parent, which must be positioned. Give the button that opens it aria-haspopup="menu". */
export function Menu({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: ReactNode; label: string }) {
  const [shown, setShown] = useState(open);
  const card = useRef<HTMLDivElement>(null), close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; });
  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open || !shown) return;
    const t = setTimeout(() => setShown(false), still() ? 0 : 160);
    return () => clearTimeout(t);
  }, [open, shown]);
  useEffect(() => {
    if (!open) return;
    const el = card.current!, before = document.activeElement as HTMLElement | null;
    el.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      const t = e.target as Element;
      if (el.contains(t)) return;
      const opener = t.closest?.('[aria-haspopup="menu"]');
      if (opener && el.parentElement?.contains(opener)) return; // its own button closes it
      // The tap only closes the menu; it doesn't also press what's underneath.
      const swallow = (c: Event) => { c.preventDefault(); c.stopPropagation(); };
      const end = () => setTimeout(() => window.removeEventListener("click", swallow, true), 100);
      window.addEventListener("click", swallow, true);
      window.addEventListener("pointerup", end, { once: true }); window.addEventListener("pointercancel", end, { once: true });
      close.current();
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close.current(); } };
    document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", key, true);
      if (el.contains(document.activeElement) && before?.isConnected && !opensKeyboard(before)) before.focus({ preventScroll: true });
    };
  }, [open]);
  const arrows = (e: ReactKeyboardEvent) => {
    const items = [...card.current!.querySelectorAll<HTMLElement>("[role^=menuitem]")], at = items.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "ArrowDown" ? (at + 1) % items.length : e.key === "ArrowUp" ? (at <= 0 ? items.length : at) - 1 : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : -1;
    if (to >= 0) { e.preventDefault(); items[to]?.focus(); }
    if (e.key === "Tab") close.current();
  };
  if (!shown) return null;
  return <div ref={card} className={`m-menu${open ? "" : " m-shut"}`} role="menu" aria-label={label} aria-hidden={open ? undefined : true} tabIndex={-1} onKeyDown={arrows}><Dismiss.Provider value={() => close.current()}>{children}</Dismiss.Provider></div>;
}
export function MenuItem({ icon, checked, onClick, children }: { icon?: string; checked?: boolean; onClick: () => void; children: ReactNode }) {
  const dismiss = useContext(Dismiss);
  return (
    <button type="button" className="m-item" tabIndex={-1} role={checked === undefined ? "menuitem" : "menuitemradio"} aria-checked={checked} onClick={() => { dismiss(); onClick(); }}>
      <span className="m-lead">{checked ? <Icon name="check" size={18} /> : icon ? <Icon name={icon} size={20} /> : null}</span><span className="m-name">{children}</span>
    </button>
  );
}
export const MenuRule = () => <div className="m-rule" role="separator" />;

// ---- saving ring ----
export function Ring({ done }: { done: boolean }) {
  return (
    <svg className={`m-ring${done ? " m-done" : ""}`} width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g className="m-spin"><circle cx="13" cy="13" r="11" pathLength="100" /></g>
      <path d="M8.3 13.4l3.2 3.2 6.300-6.600" pathLength="100" />
    </svg>
  );
}
