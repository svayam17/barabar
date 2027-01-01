"use client";
import { useState } from "react";
import { money } from "@/lib/format";
import { Sheet } from "./motion";
import { useApp } from "./store";

// How each app is opened: its own link on iPhone, its package on Android. "Any other" is the link every UPI app answers to.
const APPS = [
  { name: "Google Pay", ios: "tez://upi/pay", pkg: "com.google.android.apps.nbu.paisa.user" },
  { name: "PhonePe", ios: "phonepe://pay", pkg: "com.phonepe.app" },
  { name: "Paytm", ios: "paytmmp://pay", pkg: "net.one97.paytm" },
  { name: "BHIM", ios: "bhim://upi/pay", pkg: "in.org.npci.upiapp" },
  { name: "Any other UPI app", ios: "upi://pay", pkg: "" },
];
export function upiLink(app: (typeof APPS)[number], to: { upi: string; name: string }, minor: number, android: boolean) {
  const q = Object.entries({ pa: to.upi, pn: to.name, am: (minor / 100).toFixed(2), cu: "INR", tn: "Splitright" }).map(([k, v]) => `${k}=${encodeURIComponent(v).replace("%40", "@")}`).join("&");
  if (!android) return `${app.ios}?${q}`;
  return app.pkg ? `intent://pay?${q}#Intent;scheme=upi;package=${app.pkg};end` : `upi://pay?${q}`;
}

export function UpiId({ id }: { id: string }) {
  const { toast } = useApp();
  const copy = async () => { try { await navigator.clipboard.writeText(id); toast("UPI ID copied"); } catch { toast("Press and hold the UPI ID to copy it."); } };
  return <div className="upi"><span className="grow"><span className="small soft" style={{ display: "block" }}>UPI ID</span><b>{id}</b></span><button type="button" className="btn sm" onClick={copy}>Copy</button></div>;
}
/** Who to pay and where, a choice of UPI apps, then the question only the payer can answer. */
export default function PayTo({ name, upi, amount, busy, onPaid }: { name: string; upi: string; amount: number; busy: boolean; onPaid: () => void }) {
  const [open, setOpen] = useState(false), [went, setWent] = useState("");
  const first = name.split(" ")[0], android = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);
  return (
    <div className="stack">
      <UpiId id={upi} />
      <button type="button" className="btn dark wide" disabled={!amount} onClick={() => { setWent(""); setOpen(true); }}>Pay {first} by UPI</button>
      {open && !went && <Sheet title={`Pay ${money(amount)}`} onClose={() => setOpen(false)}>
        <div className="stack">
          <UpiId id={upi} />
          <div>{APPS.map((a) => <a key={a.name} className="item upi-app" href={upiLink(a, { upi, name }, amount, android)} onClick={() => setTimeout(() => setWent(a.name), 600)}>{a.name}</a>)}</div>
          <p className="small soft">Opens the app with the amount and UPI ID filled in. Pick one that&apos;s on your phone.</p>
        </div>
      </Sheet>}
      {open && went && <Sheet title="Did it go through?" onClose={() => setOpen(false)}>
        <div className="stack">
          <p className="soft">Record it only if {money(amount)} has left your account.</p>
          <button className="btn primary wide" disabled={busy} onClick={onPaid}>Yes, record {money(amount)}</button>
          <button className="btn wide" onClick={() => setWent("")}>No, try another app</button>
          <p className="small soft">If the app didn&apos;t open or refused the payment, copy the UPI ID and pay {first} from inside your app.</p>
          <UpiId id={upi} />
        </div>
      </Sheet>}
    </div>
  );
}
