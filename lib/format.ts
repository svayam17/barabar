import type { Category, Currency } from "./types.ts";
export const CURRENCIES: Currency[] = ["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB"];
export function money(minor: number, currency: Currency = "INR"): string {
  const whole = minor % 100 === 0;
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency", currency, currencyDisplay: "narrowSymbol",
    minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2,
  }).format(minor / 100);
}
/** "1,250.50" -> 125050. Returns null when it isn't a valid amount. */
export function parseMoney(s: string): number | null {
  const t = s.replace(/[,\s₹$€£]/g, "");
  if (!/^\d{1,9}(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return null;
  const [a, b = ""] = t.split(".");
  return Number(a || 0) * 100 + Number(b.padEnd(2, "0"));
}
export const plain = (minor: number) => (minor % 100 ? (minor / 100).toFixed(2) : String(minor / 100));
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "food", label: "Food" }, { id: "drinks", label: "Drinks" }, { id: "groceries", label: "Groceries" }, { id: "travel", label: "Travel" },
  { id: "fuel", label: "Fuel" }, { id: "stay", label: "Stay" }, { id: "rent", label: "Rent" }, { id: "bills", label: "Bills" },
  { id: "fun", label: "Fun" }, { id: "shopping", label: "Shopping" }, { id: "health", label: "Health" },
  { id: "gifts", label: "Gifts" }, { id: "work", label: "Work" }, { id: "other", label: "Other" },
];
export const viaLabel = { upi: "UPI", cash: "cash" } as const;
export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? "Other";
const utc = (d: string) => new Date(d + "T00:00:00Z");
export const shortDate = (d: string) => utc(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
export const longDate = (d: string) => utc(d).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const monthLabel = (d: string) => utc(d.slice(0, 7) + "-01").toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
