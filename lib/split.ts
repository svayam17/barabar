import type { Amounts, Currency, Expense, Group, PersonId, Split } from "./types.ts";

/** Divide `total` by weights so the parts are whole minor units and add up exactly. */
export function divide(total: number, weights: Amounts): Amounts {
  const ids = Object.keys(weights).map(Number).filter((id) => weights[id] > 0).sort((a, b) => a - b);
  const sum = ids.reduce((s, id) => s + weights[id], 0);
  if (!ids.length || sum <= 0) throw new Error("Choose at least one person to split with.");
  const out: Amounts = {};
  const rest: { id: number; frac: number }[] = [];
  let used = 0;
  for (const id of ids) {
    const raw = (total * weights[id]) / sum;
    out[id] = Math.floor(raw + 1e-9);
    used += out[id];
    rest.push({ id, frac: raw - out[id] });
  }
  rest.sort((a, b) => b.frac - a.frac || a.id - b.id);
  for (let i = 0, left = total - used; left > 0; i++, left--) out[rest[i % rest.length].id]++;
  return out;
}

const total = (a: Amounts) => Object.values(a).reduce((s, v) => s + v, 0);
const clean = (a: Amounts): Amounts => Object.fromEntries(Object.entries(a).filter(([, v]) => v !== 0));
const ones = (people: PersonId[]): Amounts => Object.fromEntries(people.map((p) => [p, 1]));

/** Turn a split into what each person owes. Throws an Error with a message fit to show a person. */
export function computeShares(amount: number, split: Split): Amounts {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Enter an amount above zero.");
  if (split.mode !== "equal" && split.mode !== "items" && split.mode !== "adjust" && Object.values(split.values).some((v) => !(v >= 0)))
    throw new Error("Split values can't be negative.");
  switch (split.mode) {
    case "equal": return clean(divide(amount, ones(split.people)));
    case "exact": {
      if (Object.values(split.values).some((v) => !Number.isSafeInteger(v))) throw new Error("Enter whole paise only.");
      if (total(split.values) !== amount) throw new Error("The amounts don't add up to the total.");
      return clean(split.values);
    }
    case "percent": {
      if (total(split.values) !== 10000) throw new Error("The percentages don't add up to 100.");
      return clean(divide(amount, split.values));
    }
    case "shares": return clean(divide(amount, split.values));
    case "adjust": {
      if (!split.people.length) throw new Error("Choose at least one person to split with.");
      const extra: Amounts = Object.fromEntries(split.people.map((p) => [p, split.values[p] ?? 0]));
      if (Object.values(extra).some((v) => !Number.isSafeInteger(v) || v < 0)) throw new Error("Extras can't be negative.");
      const base = amount - total(extra);
      if (base < 0) throw new Error("The extras come to more than the total.");
      const even = base ? divide(base, ones(split.people)) : {};
      return clean(Object.fromEntries(split.people.map((p) => [p, (even[p] ?? 0) + extra[p]])));
    }
    case "items": {
      if (!split.items.length) throw new Error("Add at least one item.");
      const own: Amounts = {};
      for (const it of split.items) {
        if (!Number.isSafeInteger(it.amount) || it.amount <= 0) throw new Error("Every item needs a price.");
        if (!it.people.length) throw new Error(`Choose who had ${it.name || "each item"}.`);
        for (const [p, v] of Object.entries(divide(it.amount, ones(it.people)))) own[+p] = (own[+p] ?? 0) + v;
      }
      const rest = amount - total(own);
      if (rest < 0) throw new Error("The items come to more than the total.");
      const extra = rest ? divide(rest, own) : {};
      return clean(Object.fromEntries(Object.keys(own).map((p) => [p, own[+p] + (extra[+p] ?? 0)])));
    }
  }
}

export interface Debt { from: PersonId; to: PersonId; amount: number }

/** Fewest-payments style settlement of a set of net balances (positive = is owed). */
export function settleNets(nets: Amounts): Debt[] {
  const side = (sign: 1 | -1) => Object.entries(nets).filter(([, v]) => v * sign > 0)
    .map(([id, v]) => ({ id: +id, left: Math.abs(v) }));
  const owed = side(1), owes = side(-1), out: Debt[] = [];
  const order = (a: { id: number; left: number }, b: { id: number; left: number }) => b.left - a.left || a.id - b.id;
  while (owed.length && owes.length) {
    owed.sort(order); owes.sort(order);
    // An exact match closes two people with one payment.
    let c = owed[0], d = owes[0];
    for (const x of owed) { const m = owes.find((y) => y.left === x.left); if (m) { c = x; d = m; break; } }
    const amount = Math.min(c.left, d.left);
    out.push({ from: d.id, to: c.id, amount });
    c.left -= amount; d.left -= amount;
    if (!c.left) owed.splice(owed.indexOf(c), 1);
    if (!d.left) owes.splice(owes.indexOf(d), 1);
  }
  return out;
}

export function netsOf(expenses: Pick<Expense, "payers" | "shares">[]): Amounts {
  const n: Amounts = {};
  for (const e of expenses) {
    for (const [p, v] of Object.entries(e.payers)) n[+p] = (n[+p] ?? 0) + v;
    for (const [p, v] of Object.entries(e.shares)) n[+p] = (n[+p] ?? 0) - v;
  }
  return clean(n);
}

/** Who owes whom, keeping each original pair (no simplification). */
export function pairDebts(expenses: Pick<Expense, "payers" | "shares">[]): Debt[] {
  const pair = new Map<string, number>(); // "low-high": positive means low owes high
  for (const e of expenses) for (const d of settleNets(netsOf([e]))) {
    const [lo, hi] = d.from < d.to ? [d.from, d.to] : [d.to, d.from];
    pair.set(`${lo}-${hi}`, (pair.get(`${lo}-${hi}`) ?? 0) + (d.from === lo ? d.amount : -d.amount));
  }
  const out: Debt[] = [];
  for (const [k, v] of pair) {
    const [lo, hi] = k.split("-").map(Number);
    if (v > 0) out.push({ from: lo, to: hi, amount: v });
    if (v < 0) out.push({ from: hi, to: lo, amount: -v });
  }
  return out.sort((a, b) => b.amount - a.amount);
}

export interface ContextDebt extends Debt { currency: Currency; groupId: string | null }

/** Every open debt, per group and currency. Groups with `simplify` on use the fewest payments. */
export function allDebts(expenses: Expense[], groups: Group[]): ContextDebt[] {
  const buckets = new Map<string, Expense[]>();
  for (const e of expenses) {
    if (e.deleted) continue;
    const k = `${e.groupId ?? ""}|${e.currency}`;
    buckets.has(k) ? buckets.get(k)!.push(e) : buckets.set(k, [e]);
  }
  const out: ContextDebt[] = [];
  for (const [k, list] of buckets) {
    const [gid, currency] = k.split("|") as [string, Currency];
    const simplify = !!gid && !!groups.find((g) => g.id === gid)?.simplify;
    for (const d of simplify ? settleNets(netsOf(list)) : pairDebts(list)) out.push({ ...d, currency, groupId: gid || null });
  }
  return out;
}

/** One line of what a debt is made of. Positive adds to what the payer owes, negative takes off it. */
export interface Part { expense: Expense; amount: number }
/** The expenses behind a debt, oldest first, since the two were last even. With simplified debts it's everything the payer
 *  owes in that group, because one payment can stand in for several. The parts always add up to `total`. */
export function debtParts(expenses: Expense[], groups: Group[], d: ContextDebt): { parts: Part[]; total: number; simplified: boolean } {
  const simplified = !!d.groupId && !!groups.find((g) => g.id === d.groupId)?.simplify;
  const all = expenses.filter((e) => !e.deleted && e.groupId === d.groupId && e.currency === d.currency)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((e) => ({ expense: e, amount: simplified ? (e.shares[d.from] ?? 0) - (e.payers[d.from] ?? 0)
      : settleNets(netsOf([e])).reduce((t, x) => t + (x.from === d.from && x.to === d.to ? x.amount : x.from === d.to && x.to === d.from ? -x.amount : 0), 0) }))
    .filter((p) => p.amount !== 0);
  let sum = 0, start = 0;
  all.forEach((p, i) => { sum += p.amount; if (sum === 0) start = i + 1; });
  return { parts: all.slice(start), total: sum, simplified };
}
