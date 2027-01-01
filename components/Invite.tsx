"use client";
import { useState } from "react";
import { BASE } from "@/lib/base";

/** The group code, easy to read out, with one tap to send it. */
export function Invite({ group, code }: { group: string; code: string }) {
  const [done, setDone] = useState(""), nice = `${code.slice(0, 4)} ${code.slice(4)}`;
  async function share() {
    const text = `Join ${group} on Splitright\n${location.origin}${BASE}\nGroup code: ${nice}`;
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); setDone("Copied"); } } catch { /* closed the share sheet */ }
  }
  return <div className="upi"><span className="grow"><span className="small soft" style={{ display: "block" }}>Group code</span><b style={{ fontSize: 22, letterSpacing: ".04em" }}>{nice}</b></span><button type="button" className="btn sm" onClick={share}>{done || "Share"}</button></div>;
}
