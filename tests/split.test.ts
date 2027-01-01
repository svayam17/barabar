import test from "node:test";
import assert from "node:assert/strict";
import { allDebts, computeShares, divide, netsOf, pairDebts, settleNets } from "../lib/split.ts";
import type { Amounts, Expense, Group, Split } from "../lib/types.ts";

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const sum = (a: Amounts) => Object.values(a).reduce((s, v) => s + v, 0);
const some = () => { const n = int(1, 9), s = new Set<number>(); while (s.size < n) s.add(int(1, 24)); return [...s]; };
const amount = () => int(1, [500, 1e6, 99_999_999_999][int(0, 2)]);

function randomSplit(total: number): Split {
  const people = some();
  const part = (t: number) => divide(t, Object.fromEntries(people.map((p) => [p, int(1, 50)])));
  switch (int(0, 5)) {
    case 0: return { mode: "equal", people };
    case 1: return { mode: "exact", values: part(total) };
    case 2: return { mode: "percent", values: part(10000) };
    case 3: return { mode: "shares", values: Object.fromEntries(people.map((p) => [p, int(1, 9) / 2])) };
    case 4: return { mode: "adjust", people, values: part(int(0, total)) };
    default: {
      const items = []; let left = total;
      for (let i = int(1, 6); i > 0 && left > 0; i--) { const a = int(1, left); left -= a; items.push({ name: "x", amount: a, people: some() }); }
      return { mode: "items", items };
    }
  }
}

test("every split adds up exactly, with no negative or fractional parts", () => {
  for (let i = 0; i < 20000; i++) {
    const total = amount(), split = randomSplit(total), shares = computeShares(total, split);
    assert.equal(sum(shares), total, JSON.stringify({ total, split }));
    for (const v of Object.values(shares)) assert.ok(Number.isSafeInteger(v) && v > 0);
  }
});

test("known answers", () => {
  assert.deepEqual(computeShares(10000, { mode: "equal", people: [1, 2, 3] }), { 1: 3334, 2: 3333, 3: 3333 });
  assert.deepEqual(computeShares(10000, { mode: "adjust", people: [1, 2], values: { 1: 2000 } }), { 1: 6000, 2: 4000 });
  assert.deepEqual(computeShares(33000, { mode: "items", items: [{ name: "a", amount: 10000, people: [1] }, { name: "b", amount: 20000, people: [2] }] }), { 1: 11000, 2: 22000 });
  assert.throws(() => computeShares(100, { mode: "exact", values: { 1: 99 } }));
  assert.throws(() => computeShares(100, { mode: "percent", values: { 1: 9999 } }));
  assert.throws(() => computeShares(0, { mode: "equal", people: [1] }));
  assert.throws(() => computeShares(100, { mode: "items", items: [{ name: "a", amount: 101, people: [1] }] }));
});

const expense = (groupId: string | null): Expense => {
  const total = int(1, 1e6);
  return { groupId, currency: rnd() < 0.8 ? "INR" : "USD", deleted: rnd() < 0.1, payers: divide(total, Object.fromEntries(some().map((p) => [p, int(1, 5)]))),
    shares: computeShares(total, randomSplit(total)) } as Expense;
};
const flow = (debts: { from: number; to: number; amount: number }[]) =>
  netsOf(debts.map((d) => ({ payers: { [d.to]: d.amount }, shares: { [d.from]: d.amount } })));

test("debts clear the nets, and simplifying never changes what anyone is owed", () => {
  for (let i = 0; i < 1500; i++) {
    const list = Array.from({ length: int(1, 12) }, () => expense(null)), nets = netsOf(list);
    assert.equal(sum(nets), 0);
    assert.deepEqual(flow(settleNets(nets)), nets);
    assert.deepEqual(flow(pairDebts(list)), nets);
    assert.ok(settleNets(nets).length <= Math.max(0, Object.keys(nets).length - 1));
  }
});

test("allDebts keeps groups and currencies apart and ignores deleted expenses", () => {
  const groups = [{ id: "a", simplify: true }, { id: "b", simplify: false }] as Group[];
  for (let i = 0; i < 500; i++) {
    const list = Array.from({ length: 15 }, () => expense([null, "a", "b"][int(0, 2)]));
    const debts = allDebts(list, groups);
    for (const g of [null, "a", "b"]) for (const c of ["INR", "USD"]) {
      const live = list.filter((e) => !e.deleted && e.groupId === g && e.currency === c);
      assert.deepEqual(flow(debts.filter((d) => d.groupId === g && d.currency === c)), netsOf(live));
    }
  }
});

test("what a debt is made of always adds up", async () => {
  const { debtParts, allDebts: debtsOf } = await import("../lib/split.ts");
  let seed = 7; const R = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
  for (let round = 0; round < 300; round++) {
    const simplify = round % 2 === 0, g = { id: "g", simplify } as never;
    const list = Array.from({ length: 1 + R(12) }, (_, i) => { const amount = 1 + R(99999), ppl = [1, 2, 3, 4, 5].filter(() => R(2)), pay = 1 + R(5), to = 1 + R(5);
      const settle = R(4) === 0 && pay !== to;
      return { id: String(i), groupId: "g", currency: "INR", deleted: R(9) === 0, kind: settle ? "settlement" : "expense", date: `2027-01-${10 + R(9)}`, createdAt: String(i).padStart(3, "0"), payers: { [pay]: amount }, shares: settle ? { [to]: amount } : computeShares(amount, { mode: "equal", people: ppl.length ? ppl : [1] }) }; }) as never[];
    const debts = debtsOf(list, [g]);
    for (const d of debts) {
      const { parts, total } = debtParts(list, [g], d);
      assert.equal(parts.reduce((t, p) => t + p.amount, 0), total);
      assert.equal(total, simplify ? debts.filter((x) => x.from === d.from).reduce((t, x) => t + x.amount, 0) : d.amount);
    }
  }
});
