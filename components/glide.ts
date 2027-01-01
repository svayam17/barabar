/** Rows slide to their new place when the list around them changes, instead of jumping. Only transforms and opacity, so it costs nothing to draw. */
type Was = { top: number; left: number; width: number; height: number; el: HTMLElement };
let before: Map<string, Was> | null = null, quietly = true;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const rows = () => document.querySelectorAll<HTMLElement>(".paper > .screen [data-row]");

/** Call just before the change. `gone`: rows that disappear shrink away (a deletion, not a filter). */
export function remember(gone = false) {
  before = null;
  if (still()) return;
  const map = new Map<string, Was>();
  for (const el of rows()) {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0) continue;
    if (r.top > innerHeight + 200) break; // nobody can see the rest
    map.set(el.dataset.row!, { top: r.top, left: r.left, width: r.width, height: r.height, el });
  }
  before = map; quietly = !gone;
}
/** Call right after the change, before the browser draws. */
export function glide() {
  const was = before;
  before = null;
  if (!was) return;
  const here = new Set<string>();
  let nth = 0;
  for (const el of rows()) {
    const top = el.getBoundingClientRect().top, old = was.get(el.dataset.row!);
    here.add(el.dataset.row!);
    if (top > innerHeight) break;
    if (old && Math.abs(old.top - top) > 1 && Math.abs(old.top - top) < innerHeight) el.animate([{ transform: `translate3d(0,${old.top - top}px,0)` }, { transform: "none" }], { duration: 460, easing: "cubic-bezier(.25,1.1,.4,1)" });
    else if (!old && was.size && !el.classList.contains("fresh")) el.animate([{ opacity: 0, transform: "translate3d(0,14px,0) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 340, delay: Math.min(nth++, 8) * 28, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" });
  }
  if (quietly) return;
  let n = 0;
  for (const [id, w] of was) {
    if (here.has(id) || w.el.isConnected || n++ > 2) continue;
    const copy = w.el.cloneNode(true) as HTMLElement;
    copy.setAttribute("aria-hidden", "true"); copy.inert = true;
    copy.style.cssText = `position:fixed;z-index:30;margin:0;pointer-events:none;top:${w.top}px;left:${w.left}px;width:${w.width}px;height:${w.height}px`;
    document.body.append(copy);
    copy.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.86)" }], { duration: 240, easing: "ease-in", fill: "forwards" });
    setTimeout(() => copy.remove(), 250);
  }
}
