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
  money("25 eggs 180", 180, "25 eggs"); money("900 pizzas 3", 900, "Pizzas 3"); money("3.5 x 900", 900);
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
    drinks: ["tea", "chai", "Coffee", "cofee", "cutting chai", "beer", "2 beers", "old monk", "juice", "water bottles", "cold drinks", "drinks", "lassi", "tea at dhaba", "coffee at hotel"],
    food: ["tea and snacks", "restaurent", "biryani", "dinner with drinks at hotel", "Maggi point", "dhaba", "momos", "thali", "swiggy", "Zomato order", "hotel dinner", "dinner at hotel", "train food"],
    groceries: ["blinkit", "Zepto", "dmart", "Groceries", "milk", "eggs", "A2 milk"],
    travel: ["auto", "ola", "Uber to airport", "rapido", "tempo", "Volvo", "train tickets", "flight", "FASTag", "toll", "bike rent", "cab"],
    fuel: ["petrl", "petrol", "diesel", "petrol for cab"], stay: ["hotel", "hostel", "airbnb", "OYO", "camp", "villa", "tents"], rent: ["rent", "flat rent"],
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

test("other numbers in the line aren't taken for the price", () => {
  const all = ["Mahek Gupta", "Svayam Shah", "Dev", "Purva"].map((name, i) => ({ id: i + 1, name })), q = (l: string) => parseQuick(l, { me: 2, pool: all });
  for (const [l, rupees] of [["2 rooms 4500 manali", 4500], ["3 pizzas 900 yesterday", 900], ["dinner 1200 for 4", 1200], ["cab 500 terminal 2", 500], ["31 dec dinner 1200", 1200], ["30 beers 4500", 4500],
    ["dinner 1200 on 31 dec", 1200], ["5 star hotel 9000", 9000], ["1,20,000 villa", 120000], ["train 1200 pnr 2456789", 1200], ["cab 500 98765 43210", 500], ["new year party 5000 2027", 5000], ["8.30 dinner 1200", 1200],
    ["1.5 k villa", 1500], ["4 tickets 500 each", 2000], ["3 x 900 rafting", 2700], ["2027 chai", 2027], ["12 coffee", 12], ["jan 5 cab 700", 700], ["450+200 dinner", 650], ["20 chai", 20]] as [string, number][])
    assert.equal(q(l).amount, rupees * 100, l);
  for (const [l, c] of [["50 usd dinner", "USD"], ["20 € dinner", "EUR"], ["aed 30 cab", "AED"], ["300 baht massage", "THB"], ["300 rs cab", "INR"]] as const) assert.equal(q(l).currency, c, l);
});
test("people with more words after them, people left out, and repayments", () => {
  const all = ["Mahek Gupta", "Svayam Shah", "Dev", "Purva"].map((name, i) => ({ id: i + 1, name })), q = (l: string) => parseQuick(l, { me: 2, pool: all });
  for (const l of ["1200 cab with dev to airport", "1200 maggi with dev at cafe", "1200 cab with dev yesterday"]) assert.deepEqual(q(l).people, [2, 3], l);
  assert.deepEqual(q("900 dinner without dev").people, [1, 2, 4]); assert.equal(q("500 gift for dev").people, null);
  assert.deepEqual(q("500 to dev").repay, { from: 2, to: 3 }); assert.deepEqual(q("i paid dev 500").repay, { from: 2, to: 3 }); assert.deepEqual(q("gave purva 500 cash").repay, { from: 2, to: 4 });
  assert.deepEqual(q("dev paid me 500").repay, { from: 3, to: 2 }); assert.deepEqual(q("dev gave me back 500").repay, { from: 3, to: 2 });
  for (const l of ["500 cab to dev", "500 cab paid by dev", "dev paid 500", "500 dev", "500 dinner with dev", "paid 500 dinner", "500 to airport"]) assert.equal(q(l).repay, null, l);
  assert.equal(q("900 dinner paid by dev and purva").several, true); assert.equal(q("900 dinner paid by dev").several, false); assert.equal(q("900 dinner").several, false);
});

test("everyday lines from a trip", () => {
  const all = ["Mahek Gupta", "Svayam Shah", "Dev", "Purva"].map((name, i) => ({ id: i + 1, name })), q = (l: string) => parseQuick(l, { me: 2, pool: all });
  for (const [l, rupees] of [["2 chai 30", 30], ["3 samosa 30", 30], ["room 203 1500 each", 1500], ["bus tickets 31 dec 1400 each", 1400], ["dinner at 9 500 each", 500], ["4 x 4 jeep 5000", 5000], ["2 x 2 volvo 1400", 1400],
    ["1200 x 3 snow suits", 3600], ["hotel 3k x 4", 12000], ["2030 dinner at 9", 2030], ["2025 hotel 2 rooms", 2025], ["31 marie biscuit 2 packs", 31], ["4 tickets 500 each", 2000], ["3 x 900 rafting", 2700], ["10 parking", 10],
    ["20 water bottle", 20], ["chai 10", 10], ["12.5 coffee 2", 12.5], ["petrol 1500 on day 2", 1500], ["day 3 lunch 2200", 2200], ["rohtang permit 550 x 24", 13200], ["new year cake 1,499", 1499], ["5k bonfire", 5000], ["auto 31", 31],
    ["2.5k snow suit", 2500], ["24 log dinner 9600", 9600], ["maggi 60", 60], ["500 toll 2 jan", 500], ["hotel 1500 room 203", 1500], ["gloves 250 + cap 150", 400], ["dal makhani 340 naan 120", 460], ["shared auto 20 each 5 people", 100], ["snow bike 1500 per person 4 people", 6000], ["zipline 800x2", 1600], ["cab 500 to 1200", 1200], ["hotel 1500 seat 32 dinner 400", 1900], ["volvo 1400 seat 32", 1400], ["lunch 1800 table 45", 1800], ["hotel room 2 nights 1500 per night", 3000], ["3 x 900 + 200 tip", 2900], ["2 nights x 1500", 3000], ["200 + 1200 x 3 suits", 3800]] as [string, number][]) assert.equal(q(l).amount, rupees * 100, l);
  assert.deepEqual(q("200 cake for me").people, [2]); assert.equal(q("200 cake for dev").people, null);
});

test("upi or cash", () => {
  const q = (l: string) => parseQuick(l, { me: 2, pool: [{ id: 1, name: "Mahek Gupta" }, { id: 2, name: "Svayam Shah" }, { id: 3, name: "Dev" }] });
  for (const [l, text, via] of [["1200 dinner upi", "Dinner", "upi"], ["1200 dinner by upi", "Dinner", "upi"], ["dinner cash 1200", "Dinner", "cash"], ["900 cab with dev in cash", "Cab", "cash"], ["60 tea gpay", "Tea", "upi"], ["60 tea paid by cash", "Tea", "cash"],
    ["60 tea", "Tea", null], ["500 cashew", "Cashew", null], ["500 cash withdrawal", "Cash withdrawal", null]] as const) { assert.equal(q(l).via, via, l); assert.equal(q(l).text, text, l); }
  assert.deepEqual(q("900 cab with dev in cash").people, [2, 3]);
});
