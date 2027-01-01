import test from "node:test";
import assert from "node:assert/strict";
import { guessCategory, parseQuick, type Quick } from "../lib/quick.ts";
import { PEOPLE } from "../lib/people.ts";

const ME = 2, DEV = 7, PURVA = 18, NETAL = 16, AADIT = 21, ADITI = 15, DEVESH = 22;
const parse = (s: string) => parseQuick(s, { me: ME, pool: PEOPLE });
const is = (line: string, want: Partial<Quick>) => {
  const got = parse(line);
  for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k as keyof Quick], v, `${JSON.stringify(line)} ${k}`);
};
const money = (line: string, rupees: number | null, text?: string) => is(line, { amount: rupees === null ? null : Math.round(rupees * 100), ...(text === undefined ? {} : { text }) });

test("amounts in every everyday form", () => {
  money("1200 dinner", 1200, "Dinner");
  money("dinner 1200", 1200, "Dinner");
  money("  dinner   at  shack   1200 ", 1200, "Dinner at shack");
  money("₹1,200.50 dinner", 1200.5, "Dinner");
  money("₹ 1,200 dinner", 1200, "Dinner");
  money("rs 300 cab", 300, "Cab"); money("Rs.300 cab", 300, "Cab"); money("300rs cab", 300, "Cab");
  money("300 rs cab", 300, "Cab"); money("cab 300/-", 300, "Cab"); money("cab 300 rupees", 300, "Cab"); money("INR 300 cab", 300, "Cab");
  money("1.5k villa", 1500, "Villa"); money("villa 12k", 12000, "Villa"); money("1.125k villa", 1125, "Villa");
  money("2 lakh villa", 200000, "Villa"); money("1.25 lac villa", 125000, "Villa"); money("1,00,000 villa", 100000, "Villa");
  money("450+200 dinner", 650, "Dinner"); money("dinner 450 + 200.50", 650.5, "Dinner"); money(".50 toffee", 0.5, "Toffee");
  money("1200, dinner", 1200, "Dinner"); money("1200 for dinner", 1200, "Dinner"); money("spent rs 90 on chai", 90, "Spent on chai");
});

test("limits", () => {
  money("999999999.99 x", 999999999.99); money("1000000000 x", null); money("10.123 x", null); money("999999999+1 x", null); money("9999999 lakh", null);
  money("0 dinner", null, "Dinner"); money("0.00", null, ""); money("-200 dinner", null); money("", null, ""); money("dinner", null, "Dinner");
});

test("which number is the price", () => {
  money("3 pizzas 900", 900, "3 pizzas"); money("2 chai 40", 40, "2 chai"); money("24 eggs 180", 180, "24 eggs");
  money("25 eggs 180", 25); money("900 pizzas 3", 900, "Pizzas 3"); money("3.5 x 900", 3.5);
  money("3 pizzas 900 with dev", 900, "3 pizzas"); money("5 rooms ₹8000 oyo", 8000, "5 rooms oyo"); money("1200 room 4 ₹50 tip", 50);
  money("dinner 1200 yesterday", 1200, "Dinner yesterday"); money("dinner for 4 1200", 1200, "Dinner for 4"); money("a 10 b 20 c", null, "A 10 b 20 c");
  for (const s of ["A2 milk", "4x4 ride", "7up", "t20 match", "room A101", "1200dinner", "12:30 lunch", "5km"]) money(s, null);
  money("4x4 ride 2500", 2500, "4x4 ride"); money("7up 40", 40, "7up"); money("300 A2 milk", 300, "A2 milk");
});

test("every prefix while typing", () => {
  money("1", 1, ""); money("12", 12, ""); money("12 ", 12, ""); money("12 c", 12, "C"); money("12.", 12, ""); money("12. c", 12, "C");
  money("12.5", 12.5, ""); money("1,", 1, ""); money("450+", 450, ""); money("450+ ", 450, ""); money("₹", null); money("rs", null); money("rs 3", 3, "");
});

test("people", () => {
  const all = { amount: 120000, text: "Dinner" };
  is("1200 dinner with dev, purva and netal", { ...all, people: [ME, DEV, NETAL, PURVA] });
  is("1200 dinner with dev purva", { ...all, people: [ME, DEV, PURVA] });
  is("1200 dinner with Dev & PURVA + netal", { ...all, people: [ME, DEV, NETAL, PURVA] });
  is("1200 dinner for dev and purva", { ...all, people: [DEV, PURVA] });
  is("1200 dinner for me and dev", { ...all, people: [ME, DEV] });
  is("1200 dinner with me and dev", { ...all, people: [ME, DEV] });
  is("dinner with dev 1200", { ...all, people: [ME, DEV] });
  is("1200 with dev", { amount: 120000, text: "", people: [ME, DEV] });
  is("1200 dinner with dev and", { ...all, people: [ME, DEV] });
  is("1200 dinner with mahek gupta and aditi w.", { ...all, people: [1, ME, ADITI] });
  is("1200 dinner with svayam and dev", { ...all, people: [ME, DEV] });
  is("1200 dinner", { people: null });
});

test("only whole names count", () => {
  is("500 dinner with family", { text: "Dinner with family", people: null });
  is("500 dinner with dev and family", { text: "Dinner with dev and family", people: null });
  is("500 gift for mom", { text: "Gift for mom", people: null, category: "gifts" });
  is("500 chai with", { text: "Chai with", people: null });
  is("500 chai with pur", { text: "Chai with pur", people: null });
  is("500 chai with dev and pur", { people: null });
  is("500 chai with gupta", { people: null });
  is("500 cab with dev", { people: [ME, DEV] }); is("500 cab with deve", { people: null }); is("500 cab with devesh", { people: [ME, DEVESH] });
  is("500 cab with aadit", { people: [ME, AADIT] }); is("500 cab with aditi", { people: [ME, ADITI] }); is("500 cab with adit", { people: null });
  is("500 cab dev", { text: "Cab dev", people: null, payer: null });
  const two = [{ id: 1, name: "Dev Rao" }, { id: 2, name: "Dev Shah" }, { id: 3, name: "Om" }];
  assert.equal(parseQuick("5 x with dev", { me: 3, pool: two }).people, null);
  assert.deepEqual(parseQuick("5 x with dev shah", { me: 3, pool: two }).people, [2, 3]);
});

test("who paid", () => {
  is("900 cab paid by dev", { amount: 90000, text: "Cab", payer: DEV, people: null });
  is("dev paid 900 for cab", { amount: 90000, text: "Cab", payer: DEV });
  is("i paid 900 cab", { text: "Cab", payer: ME }); is("900 cab paid by me", { text: "Cab", payer: ME }); is("900 cab I paid", { text: "Cab", payer: ME });
  is("900 cab mahek gupta paid", { text: "Cab", payer: 1 }); is("900 cab paid by kulashekar mavudelli", { text: "Cab", payer: 4 });
  for (const s of ["900 cab paid by dev with purva", "900 cab with purva paid by dev", "cab with purva dev paid 900", "dev paid 900 cab with purva", "with purva paid by dev 900 cab"])
    is(s, { amount: 90000, text: "Cab", payer: DEV, people: [ME, PURVA] });
  is("900 cab for purva and netal paid by dev", { payer: DEV, people: [NETAL, PURVA], text: "Cab" });
  is("900 cab paid by de", { payer: null, text: "Cab paid by de" }); is("900 cab paid by", { payer: null }); is("900 cab paid", { payer: null, text: "Cab paid" });
  is("900 cab paid by uncle", { payer: null, text: "Cab paid by uncle" }); is("900 cab paid by dev and purva", { payer: null });
});

test("categories", () => {
  const want: Record<string, string[]> = {
    food: ["chai", "Maggi point", "dhaba", "momos", "thali", "swiggy", "Zomato order", "beer", "hotel dinner", "dinner at hotel", "train food", "drinks"],
    groceries: ["blinkit", "Zepto", "dmart", "Groceries", "milk", "eggs", "A2 milk"],
    travel: ["auto", "ola", "Uber to airport", "rapido", "tempo", "Volvo", "train tickets", "flight", "FASTag", "toll", "bike rent", "cab"],
    fuel: ["petrol", "diesel", "petrol for cab"], stay: ["hotel", "hostel", "airbnb", "OYO", "camp", "villa", "tents"], rent: ["rent", "flat rent"],
    bills: ["wifi", "Wi-Fi", "recharge", "electricity", "electricity bill"],
    fun: ["paragliding", "ski", "skiing", "snow bike", "Snow bikes", "rohtang", "trek", "movie", "tickets", "entry", "movie tickets", "entry fee at temple"],
    shopping: ["woollens", "jacket", "gloves", "jackets"], health: ["medicine", "medicines", "pharmacy"], gifts: ["gift for mom", "birthday gift"], work: ["office supplies"],
  };
  for (const [c, list] of Object.entries(want)) for (const t of list) assert.equal(guessCategory(t), c, t);
  for (const t of ["", "xyz", "dev", "misc", "automatic", "skip", "campus", "c"]) assert.equal(guessCategory(t), null, t);
  is("500 dinner with family", { category: "food" });
});

test("no prefix of any line breaks it", () => {
  const lines = ["₹1,200.50 dinner with dev, purva and netal paid by mahek gupta", "3 pizzas 900 for me and dev", "rs. 300/- cab paid by i paid by me", "1.5k + 2 lakh+.5 villa!!",
    "dev paid paid by dev with with for and , & +", "9999999999999999999.999 x", "-5 0 00 0.0 ₹₹ rs rs 5", "😀 12 चाय 🍕 with 🍕", "a\0b 12\n\tchai with dev\0", "aditi w. paid 12. for aadit", "$5 €6 £7 k 1k 1kk 1 k"];
  const bits = ["12", "1.5k", "₹", "rs", "with", "for", "dev", "purva", "paid", "by", "and", ",", "+", "me", "i", "chai", ".", "0", "-", "lakh", "\0", "aditi w."];
  let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 3000; i++) lines.push(Array.from({ length: 1 + rnd(9) }, () => bits[rnd(bits.length)]).join(rnd(5) ? " " : ""));
  const ids = new Set(PEOPLE.map((p) => p.id));
  for (const line of lines) for (let n = 0; n <= line.length; n++) {
    const s = line.slice(0, n), q = parse(s), say = JSON.stringify(s);
    assert.ok(q.amount === null || (Number.isSafeInteger(q.amount) && q.amount > 0 && q.amount <= 99_999_999_999), say);
    assert.ok(q.text === q.text.trim() && !/\s\s|\0/.test(q.text), say);
    assert.ok(q.payer === null || ids.has(q.payer), say);
    assert.ok(q.people === null || (q.people.length > 0 && q.people.every((p, i, a) => ids.has(p) && (!i || a[i - 1] < p))), say);
  }
});

test("quick enough to run on every key", () => {
  const long = "1+".repeat(200) + " " + "1,".repeat(200) + "x " + "with dev and ".repeat(60), t = performance.now();
  parse(long); assert.ok(performance.now() - t < 200);
});

test("a money mark sets the currency", () => {
  const of = (l: string) => { const r = parseQuick(l, { me: 1, pool: [{ id: 1, name: "A" }] }); return [r.amount, r.currency]; };
  assert.deepEqual(of("$50 dinner"), [5000, "USD"]); assert.deepEqual(of("€12.50 cab"), [1250, "EUR"]); assert.deepEqual(of("£9 tea"), [900, "GBP"]);
  assert.deepEqual(of("₹50 chai"), [5000, "INR"]); assert.deepEqual(of("rs 50 chai"), [5000, "INR"]); assert.deepEqual(of("50 chai"), [5000, null]);
});
