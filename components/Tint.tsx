"use client";
import { useLayoutEffect } from "react";

export const PAPER = "#f3f3f1", SKY = "#1042c6", SKY_LOW = "#2a63e0";
/** Colours the phone's status bar and the area behind the browser's own bars to match the screen.
 *  Older iPhones and Android read theme-color; newer Safari looks at the page background and at what is fixed to the edges. */
export function Tint({ top, bottom }: { top: string; bottom: string }) {
  useLayoutEffect(() => {
    document.documentElement.style.backgroundColor = top; document.body.style.backgroundColor = top;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", top));
    // Some iPhones only look again when a new tag appears. The first one in the page wins.
    const fresh = document.createElement("meta");
    fresh.name = "theme-color"; fresh.content = top;
    document.head.prepend(fresh);
    return () => fresh.remove();
  }, [top]);
  // Safari skips strips 10px tall or less and then keeps the colour it had, so these are 14px with 9 of them off the screen.
  // A new key per colour makes a new element, because Safari may also hold on to the colour of one it has seen.
  return <><div key={`t${top}`} className="tint" aria-hidden="true" style={{ top: -9, backgroundColor: top }} /><div key={`b${bottom}`} className="tint" aria-hidden="true" style={{ bottom: -9, backgroundColor: bottom }} /></>;
}
