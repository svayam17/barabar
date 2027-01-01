"use client";
import { useState } from "react";
import { BASE } from "@/lib/base";
import { money } from "@/lib/format";
import { Sheet } from "./motion";
import { useApp } from "./store";
import { Icon } from "./ui";

// How each app is opened: its own link on iPhone, its package on Android. The apps don't publish one agreed format and
// change it between versions, so each has alternatives; the one that last worked on this phone is tried first.
const APPS = [
  { name: "Google Pay", icon: "gpay", mark: "G", tint: ["#2f55ff", "#fff"], ios: ["tez://upi/pay", "gpay://upi/pay", "gpay://pay"], pkg: "com.google.android.apps.nbu.paisa.user" },
  { name: "PhonePe", icon: "phonepe", mark: "Ph", tint: ["#111", "#fff"], ios: ["phonepe://pay", "phonepe://upi/pay"], pkg: "com.phonepe.app" },
  { name: "Paytm", icon: "paytm", mark: "Pa", tint: ["#c9d9fb", "#111"], ios: ["paytmmp://pay", "paytmmp://upi/pay", "paytm://upi/pay"], pkg: "net.one97.paytm" },
  { name: "Navi UPI", icon: "navi", mark: "N", tint: ["#cf2a1d", "#fff"], ios: ["navi://pay", "navi://upi/pay", "navipay://upi/pay"], pkg: "com.naviapp" },
  { name: "FamApp", icon: "famapp", mark: "F", tint: ["#ffc81a", "#111"], ios: ["in.fampay.app://pay", "in.fampay.app://upi/pay", "fampay://upi/pay"], pkg: "com.fampay.in" },
  { name: "BHIM", icon: "bhim", mark: "B", tint: ["#dcdcd8", "#111"], ios: ["bhim://pay", "bhim://upi/pay"], pkg: "in.org.npci.upiapp" },
  { name: "Any other UPI app", icon: "", mark: "₹", tint: ["#fff", "#111"], ios: ["upi://pay"], pkg: "" },
];
// Official icons go in public/upi/ as gpay.png, phonepe.png and so on. Until one is there, the app's initial stands in.
const ICONS = new Set((process.env.UPI_ICONS ?? "").split(","));
const Mark = ({ a }: { a: App }) => {
  const file = ["png", "webp", "jpg", "svg"].map((x) => `${a.icon}.${x}`).find((f) => a.icon && ICONS.has(f));
  return file ? <img className="upi-mark" src={`${BASE}/upi/${file}`} alt="" width={40} height={40} />
    : <span className="upi-mark" aria-hidden="true" style={{ background: a.tint[0], color: a.tint[1], border: a.icon ? 0 : "1px solid var(--line)" }}>{a.mark}</span>;
};
type App = (typeof APPS)[number];
const ways = (app: App, android: boolean) => (android ? (app.pkg ? 2 : 1) : app.ios.length);
export function upiLink(app: App, way: number, to: { upi: string; name: string }, minor: number, android: boolean) {
  const q = Object.entries({ pa: to.upi, pn: to.name, am: (minor / 100).toFixed(2), cu: "INR", tn: "Splitright" }).map(([k, v]) => `${k}=${encodeURIComponent(v).replace("%40", "@")}`).join("&");
  if (!android) return `${app.ios[way % app.ios.length]}?${q}`;
  return app.pkg && way % 2 === 0 ? `intent://pay?${q}#Intent;scheme=upi;package=${app.pkg};end` : `upi://pay?${q}`;
}
const KEEP = "splitright-upi-ways";
const saved = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(KEEP) ?? "{}") ?? {}; } catch { return {}; } };

export function UpiId({ id }: { id: string }) {
  const { toast } = useApp();
  const copy = async () => { try { await navigator.clipboard.writeText(id); toast("UPI ID copied"); } catch { toast("Press and hold the UPI ID to copy it."); } };
  return <div className="upi"><span className="grow"><span className="small soft" style={{ display: "block" }}>UPI ID</span><b>{id}</b></span><button type="button" className="btn sm" onClick={copy}>Copy</button></div>;
}
/** Who to pay and where, a choice of UPI apps, then the question only the payer can answer. */
export default function PayTo({ name, upi, amount, busy, onPaid }: { name: string; upi: string; amount: number; busy: boolean; onPaid: () => void }) {
  const [open, setOpen] = useState(false), [went, setWent] = useState<App | null>(null), [way, setWay] = useState<Record<string, number>>(saved);
  const first = name.split(" ")[0], android = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);
  const link = (a: App, n: number) => upiLink(a, n, { upi, name }, amount, android);
  function another(a: App) {
    const next = { ...way, [a.name]: ((way[a.name] ?? 0) + 1) % ways(a, android) };
    setTimeout(() => setWay(next), 600); // after the tap has used the link
    try { localStorage.setItem(KEEP, JSON.stringify(next)); } catch { /* private browsing */ }
  }
  return (
    <div className="stack">
      <UpiId id={upi} />
      <button type="button" className="btn dark wide" disabled={!amount} onClick={() => { setWent(null); setOpen(true); }}>Pay {first} by UPI</button>
      {open && !went && <Sheet title={`Pay ${money(amount)}`} onClose={() => setOpen(false)}>
        <div className="stack">
          <UpiId id={upi} />
          <div>{APPS.map((a) => <a key={a.name} className="item upi-app" href={link(a, way[a.name] ?? 0)} onClick={() => setTimeout(() => setWent(a), 600)}><Mark a={a} /><span className="grow">{a.name}</span><Icon name="next" size={18} /></a>)}</div>
          <p className="small soft">Opens the app with the amount and UPI ID filled in. Pick one that&apos;s on your phone.</p>
        </div>
      </Sheet>}
      {open && went && <Sheet title="Did it go through?" onClose={() => setOpen(false)}>
        <div className="stack">
          <p className="soft">Record it only if {money(amount)} has left your account.</p>
          <button className="btn primary wide" disabled={busy} onClick={onPaid}>Yes, record {money(amount)}</button>
          {ways(went, android) > 1 && <a className="btn wide" href={link(went, (way[went.name] ?? 0) + 1)} onClick={() => another(went)}>{went.name} showed an error, retry</a>}
          <button className="btn wide" onClick={() => setWent(null)}>Try another app</button>
          <p className="small soft">If the app didn&apos;t open or refused the payment, copy the UPI ID and pay {first} from inside your app.</p>
          <UpiId id={upi} />
        </div>
      </Sheet>}
    </div>
  );
}
