"use client";
import { useLayoutEffect } from "react";

export const PAPER = "#f3f3f1", SKY = "#1042c6", SKY_LOW = "#2a63e0";
/** Colours the phone's status bar and the area behind the browser's own bars to match the screen.
 *  Older iPhones and Android read theme-color; newer Safari looks at the page background and at what is fixed to the edges. */
export function Tint({ top, bottom }: { top: string; bottom: string }) {
  useLayoutEffect(() => {
    document.documentElement.style.backgroundColor = top; document.body.style.backgroundColor = top;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", top));
  }, [top]);
  return <><div className="tint" aria-hidden="true" style={{ top: 0, backgroundColor: top }} /><div className="tint" aria-hidden="true" style={{ bottom: 0, backgroundColor: bottom }} /></>;
}
