import type { Category, Currency, PersonId } from "./types.ts";

/** What one typed line means, e.g. "1200 dinner with dev". Runs on every keystroke, so half-typed lines must make sense too. */
export interface Quick {
  amount: number | null; // minor units
  currency: Currency | null; // only when the line has a mark such as $ or ₹
  text: string;
  category: Category | null;
  payer: PersonId | null;
  people: PersonId[] | null;
}

// ---- amounts ----
const MARK = String.raw`(?:₹|\$|€|£|(?:rs|inr)\.?(?![a-z]))`;
const TERM = String.raw`(?:\d[\d,]*(?:\.\d*)?|\.\d+)(?:k(?![a-z0-9])|\s?(?:lakhs?|lacs?)(?![a-z0-9]))?`;
// Has to stand alone: numbers glued into words (A2, 4x4, 7up) aren't amounts. No lookbehind, which iPhones before iOS 16.4 lack.
const AMOUNT = new RegExp(
  String.raw`(^|\s)(${MARK}\s*)?(${TERM}(?:\s*\+\s*${TERM})*)\s*\+?(\s*(?:₹|/-|(?:rs|inr|rupees?)(?![a-z0-9])\.?))?(?=$|\s|[,;!?](?!\d))`, "gi");
const MAX = 99_999_999_999; // nine digits and two decimals

/** One number such as "1,200.5", "1.5k" or "2 lakh" in minor units. Null if it's too long or too precise. */
function minor(term: string): number | null {
  const m = /^([\d,]*)(?:\.(\d*))?\s?([a-z]*)$/i.exec(term.trim());
  if (!m) return null;
  const whole = m[1].replace(/,/g, "").replace(/^0+/, ""), part = m[2] ?? "";
  const places = m[3] ? (m[3].toLowerCase() === "k" ? 5 : 7) : 2;
  if (whole.length > 9 || part.length > places) return null;
  return Number((whole || "0") + part.padEnd(places, "0"));
}

interface Found { start: number; end: number; value: number | null; currency: Currency | null; marked: boolean; small: boolean }

function pickAmount(line: string): Found | null {
  const all: Found[] = [];
  for (const m of line.matchAll(AMOUNT)) {
    const parts = m[3].split("+").map(minor);
    const sum = parts.reduce<number | null>((s, v) => (s === null || v === null ? null : s + v), 0);
    all.push({
      start: m.index + m[1].length, end: m.index + m[0].length, value: sum === null || sum > MAX ? null : sum,
      currency: /\$/.test(m[2] ?? "") ? "USD" : /€/.test(m[2] ?? "") ? "EUR" : /£/.test(m[2] ?? "") ? "GBP" : m[2] || m[4] ? "INR" : null,
      marked: !!(m[2] || m[4]), small: /^\d{1,2}$/.test(m[3]) && Number(m[3]) <= 24,
    });
  }
  const marked = all.find((a) => a.marked);
  if (marked) return marked;
  const first = all.find((a) => !line.slice(0, a.start).trim());
  const last = all.find((a) => !line.slice(a.end).replace(/[\s,;!?\0]/g, ""));
  // "3 pizzas 900": the small number in front is a count.
  if (first && last && first !== last && first.small && (last.value ?? 0) > (first.value ?? 0)) return last;
  return first ?? last ?? (all.length === 1 ? all[0] : null);
}

// ---- people ----
interface Token { word: string; start: number; end: number }
const tokens = (s: string): Token[] => [...s.matchAll(/[,&+\0]|[^\s,&+\0]+/g)].map((m) => ({
  word: m[0].toLowerCase().replace(/[.!?;]+$/, ""), start: m.index, end: m.index + m[0].length,
}));
const JOIN = new Set(["and", "&", "+", ","]);
const CUT = "\0"; // stands where a phrase was taken out

/** Finds a whole name at a position. Full names beat first names; a first name two people share matches nobody. */
function nameFinder(me: PersonId, pool: { id: PersonId; name: string }[]) {
  const byName = new Map<string, PersonId | null>();
  const add = (key: string, id: PersonId) => byName.set(key, byName.has(key) && byName.get(key) !== id ? null : id);
  for (const p of pool) {
    const words = tokens(p.name).map((t) => t.word).filter(Boolean);
    if (!words.length) continue;
    add(words.join(" "), p.id);
    if (words.length > 1) add(words[0], p.id);
  }
  const longest = Math.max(1, ...[...byName.keys()].map((k) => k.split(" ").length));
  const at = (t: Token[], i: number, self: string[]): { id: PersonId; size: number } | null => {
    for (let size = Math.min(longest, t.length - i); size > 0; size--) {
      const id = byName.get(t.slice(i, i + size).map((x) => x.word).join(" "));
      if (id != null) return { id, size };
    }
    return i < t.length && self.includes(t[i].word) ? { id: me, size: 1 } : null;
  };
  const before = (t: Token[], i: number): { id: PersonId; size: number } | null => {
    for (let size = Math.min(longest, i); size > 0; size--) {
      const hit = at(t.slice(0, i), i - size, ["i"]);
      if (hit?.size === size) return hit;
    }
    return null;
  };
  return { at, before };
}
type Finder = ReturnType<typeof nameFinder>;

const cut = (s: string, from: number, to: number) => `${s.slice(0, from)} ${CUT} ${s.slice(to)}`;

/** "paid by dev", "dev paid", "i paid". */
function takePayer(line: string, names: Finder): { line: string; payer: PersonId } | null {
  const t = tokens(line);
  for (let i = 0; i < t.length; i++) {
    if (t[i].word !== "paid") continue;
    if (t[i + 1]?.word === "by") {
      const hit = names.at(t, i + 2, ["me"]);
      if (!hit) continue;
      // Two payers can't be said in one line, so leave "paid by dev and purva" alone.
      let next = i + 2 + hit.size, joined = false;
      while (next < t.length && JOIN.has(t[next].word)) { joined ||= t[next].word !== ","; next++; }
      if ((joined && next < t.length) || names.at(t, next, ["me"])) continue;
      return { line: cut(line, t[i].start, t[i + 1 + hit.size].end), payer: hit.id };
    }
    const hit = names.before(t, i), ahead = hit ? t[i - hit.size - 1]?.word : undefined;
    if (hit && !["with", "for", "and", "&", "+", "by"].includes(ahead ?? ""))
      return { line: cut(line, t[i - hit.size].start, t[i].end), payer: hit.id };
  }
  return null;
}

/** "with dev, purva and netal" includes me; "for dev and purva" doesn't. Every word must be a name. */
function takePeople(line: string, me: PersonId, names: Finder): { line: string; people: PersonId[] } | null {
  const t = tokens(line);
  for (let i = 0; i < t.length; i++) {
    if (t[i].word !== "with" && t[i].word !== "for") continue;
    const ids = new Set<PersonId>();
    let j = i + 1;
    while (j < t.length && t[j].word !== CUT) {
      if (JOIN.has(t[j].word)) { if (!ids.size) break; j++; continue; }
      const hit = names.at(t, j, ["me"]);
      if (!hit) break;
      ids.add(hit.id);
      j += hit.size;
    }
    if (!ids.size || (j < t.length && t[j].word !== CUT)) continue;
    if (t[i].word === "with") ids.add(me);
    return { line: cut(line, t[i].start, t[j - 1].end), people: [...ids].sort((a, b) => a - b) };
  }
  return null;
}

// ---- category ----
const WORDS: [Category, string][] = [
  ["food", `food, breakfast, brunch, lunch, dinner, supper, snack, meal, tiffin, chai, tea, coffee, cafe, maggi, dhaba, momo, thali, paratha,
    dosa, idli, vada, samosa, pakora, pav bhaji, vada pav, biryani, pizza, burger, sandwich, pasta, noodle, thukpa, siddu, trout, rajma, soup,
    chicken, paneer, egg roll, roll, kebab, curry, naan, roti, rice plate, ice cream, icecream, dessert, cake, sweets, mithai, jalebi, lassi,
    juice, shake, cold drink, soda, coke, drink, water bottle, mineral water, beer, wine, whisky, whiskey, rum, vodka, old monk, alcohol,
    daru, bar, pub, brewery, restaurant, swiggy, zomato, eatsure, dominos, mcdonalds, kfc, subway, starbucks, bakery, room service, barbeque, bbq, chips`],
  ["groceries", `grocery, groceries, kirana, blinkit, zepto, instamart, bigbasket, dmart, d mart, supermarket, vegetable, veggies, sabzi, fruit,
    milk, bread, egg, atta, dal, ration`],
  ["travel", `travel, cab, taxi, auto, rickshaw, ola, uber, rapido, indrive, blablacar, tempo, tempo traveller, traveller, volvo, bus, hrtc, train,
    irctc, metro, local train, flight, indigo, airport, boarding, baggage, luggage, porter, driver, parking, car rental, car rent, bike rent,
    bike rental, scooter, scooty, zoomcar, self drive, jeep, sumo, ferry, toll, fastag, train ticket, bus ticket, flight ticket, visa`],
  ["fuel", "fuel, petrol, diesel, cng, petrol pump, ev charging"],
  ["stay", `stay, hotel, hostel, zostel, airbnb, oyo, homestay, resort, room, villa, cottage, guest house, guesthouse, lodge, dorm, tent, camp,
    camping, campsite, check in, booking com`],
  ["rent", "rent, house rent, flat rent, room rent, deposit, brokerage"],
  ["bills", `bill, wifi, wi fi, internet, broadband, recharge, sim, sim card, electricity, light bill, water bill, water tanker, gas, gas cylinder,
    cylinder, lpg, maintenance, maid, cook, netflix, hotstar, spotify, subscription, airtel, jio, insurance`],
  ["fun", `fun, movie, cinema, pvr, inox, concert, party, club, game, bowling, paragliding, rafting, river rafting, ski, skiing, snow bike,
    snowbike, snowmobile, snow tube, sledge, sledging, snow scooter, zipline, zip line, zorbing, bungee, ropeway, cable car, atv, rohtang, solang,
    atal tunnel, sissu, kasol, trek, trekking, hike, guide, bonfire, hookah, museum, temple, sightseeing, permit, rohtang permit, photographer,
    safari, activity, activities, adventure`],
  ["shopping", `shopping, clothes, shirt, shoes, boots, snow boots, snow suit, jacket, gloves, socks, cap, beanie, muffler, shawl, sweater, thermals,
    woollens, woolens, woollen, souvenir, mall, mall road, amazon, flipkart, myntra, meesho, sunglasses`],
  ["health", `medicine, medical, pharmacy, chemist, doctor, hospital, clinic, tablet, first aid, oxygen, oxygen can, ors, crocin, dolo, diamox,
    sunscreen, bandage, gym, apollo`],
  ["gifts", "gift, present, bouquet, flowers, birthday, birthday gift, donation, shagun"],
  ["work", "office, work, stationery, printout, print, domain, hosting, software, laptop, coworking, client, freelancer"],
];
// Only decides when nothing more telling is there: "train tickets" is travel, "tickets" alone is fun.
const WEAK: [Category, string][] = [["fun", "ticket, entry, entry fee, entry ticket, pass"]];

const table = (list: [Category, string][]) =>
  new Map(list.flatMap(([c, words]) => words.split(",").map((w) => [w.trim().replace(/\s+/g, " "), c] as const)));
const STRONG = table(WORDS), FAINT = table(WEAK);
const LONGEST = Math.max(...[...STRONG.keys(), ...FAINT.keys()].map((k) => k.split(" ").length));

/** Longest phrase first, then the last one said: in "hotel dinner" it's the dinner that counts. */
function lookUp(words: string[], dict: Map<string, Category>): Category | null {
  for (let size = Math.min(LONGEST, words.length); size > 0; size--)
    for (let i = words.length - size; i >= 0; i--) {
      const key = words.slice(i, i + size).join(" ");
      const hit = dict.get(key) ?? dict.get(key.replace(/s$/, "")) ?? dict.get(key.replace(/es$/, ""));
      if (hit) return hit;
    }
  return null;
}
export function guessCategory(text: string): Category | null {
  const words = text.toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // What comes before "at", "to" or "for" says more: "dinner at hotel", "cab to airport".
  const turn = words.findIndex((w, i) => i > 0 && ["at", "to", "from", "for", "near", "in", "on"].includes(w));
  const head = turn > 0 ? words.slice(0, turn) : words, rest = turn > 0 ? words.slice(turn + 1) : [];
  return lookUp(words, new Map([["check in", "stay"]])) ?? lookUp(head, STRONG) ?? lookUp(rest, STRONG) ?? lookUp(words, FAINT);
}

// ---- the whole line ----
export function parseQuick(line: string, opts: { me: PersonId; pool: { id: PersonId; name: string }[] }): Quick {
  const names = nameFinder(opts.me, opts.pool);
  let rest = line.replace(/\0/g, " ").replace(/\s+/g, " ").trim();
  const opening = rest.toLowerCase();
  let payer: PersonId | null = null, people: PersonId[] | null = null;
  const phrases = () => {
    const p = payer === null ? takePayer(rest, names) : null;
    if (p) { payer = p.payer; rest = p.line; }
    const w = people === null ? takePeople(rest, opts.me, names) : null;
    if (w) { people = w.people; rest = w.line; }
  };
  phrases(); // first, so "3 pizzas 900 with dev" still ends in its price
  const found = pickAmount(rest);
  if (found) {
    rest = `${rest.slice(0, found.start)} ${rest.slice(found.end)}`;
    phrases(); // again, for "dinner with dev 1200"
  }
  let text = rest.replace(/\0/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:&+–-]+|[\s,;:&+–-]+$/g, "").replace(/\s+([,;])/g, "$1");
  // "900 for cab" and "i paid 900 on cab" are about the cab.
  const lead = /^(for|on)\s+(?=\S)/i.exec(text);
  if (lead && !opening.startsWith(lead[0].toLowerCase())) text = text.slice(lead[0].length);
  text = text.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  return { amount: found?.value || null, currency: found?.currency ?? null, text, category: guessCategory(text), payer, people };
}
