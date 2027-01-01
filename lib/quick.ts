import type { Category, Currency, PersonId, Via } from "./types.ts";

/** What one typed line means, e.g. "1200 dinner with dev". Runs on every keystroke, so half-typed lines must make sense too. */
export interface Quick {
  amount: number | null; // minor units
  currency: Currency | null; // only when the line has a mark such as $ or ₹
  text: string;
  category: Category | null;
  payer: PersonId | null;
  people: PersonId[] | null;
  repay: { from: PersonId; to: PersonId } | null; // "500 to dev": money handed over, not something to split
  via: Via | null; // "… by upi", "… cash"
  several: boolean; // "paid by dev and purva": one line can't say who paid how much
}

// ---- amounts ----
const CODE = "usd|dollars?|eur|euros?|gbp|aed|dirhams?|sgd|thb|baht|inr|rs|rupees?";
const MARK = String.raw`(?:₹|\$|€|£|(?:${CODE})\.?(?![a-z]))`;
const TERM = String.raw`(?:\d[\d,]*(?:\.\d*)?|\.\d+)(?:\s?k(?![a-z0-9])|\s?(?:lakhs?|lacs?)(?![a-z0-9]))?`;
// Has to stand alone: numbers glued into words (A2, 4x4, 7up) aren't amounts. No lookbehind, which iPhones before iOS 16.4 lack.
const AMOUNT = new RegExp(
  String.raw`(^|\s)(${MARK}\s*)?(${TERM}(?:\s*\+\s*${TERM})*)\s*\+?(\s*(?:₹|\$|€|£|/-|(?:${CODE})(?![a-z0-9])\.?))?(?=$|\s|[,;!?](?!\d))`, "gi");
const MAX = 99_999_999_999; // nine digits and two decimals

function currencyOf(mark: string): Currency | null {
  const m = mark.toLowerCase();
  return !m.trim() ? null : /\$|usd|dollar/.test(m) ? "USD" : /€|eur/.test(m) ? "EUR" : /£|gbp/.test(m) ? "GBP" : /aed|dirham/.test(m) ? "AED" : /sgd/.test(m) ? "SGD" : /thb|baht/.test(m) ? "THB" : "INR";
}

/** One number such as "1,200.5", "1.5k" or "2 lakh" in minor units. Null if it's too long or too precise. */
function minor(term: string): number | null {
  const m = /^([\d,]*)(?:\.(\d*))?\s?([a-z]*)$/i.exec(term.trim());
  if (!m) return null;
  const whole = m[1].replace(/,/g, "").replace(/^0+/, ""), part = m[2] ?? "";
  const places = m[3] ? (m[3].toLowerCase() === "k" ? 5 : 7) : 2;
  if (whole.length > 9 || part.length > places) return null;
  return Number((whole || "0") + part.padEnd(places, "0"));
}

interface Found { start: number; end: number; value: number | null; currency: Currency | null; marked: boolean; raw: string }
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const AFTER_IS_MONTH = new RegExp(`^\\s*${MONTH}(?![a-z])`, "i"), BEFORE_IS_MONTH = new RegExp(`(?:^|\\s)${MONTH}\\s*$`, "i");

function pickAmount(line: string): Found | null {
  const all: Found[] = [];
  for (const m of line.matchAll(AMOUNT)) {
    const parts = m[3].split("+").map(minor);
    const sum = parts.reduce<number | null>((s, v) => (s === null || v === null ? null : s + v), 0);
    all.push({
      start: m.index + m[1].length, end: m.index + m[0].length, value: sum === null || sum > MAX ? null : sum,
      currency: currencyOf(`${m[2] ?? ""} ${m[4] ?? ""}`), marked: !!(m[2] || m[4]), raw: m[3].trim(),
    });
  }
  // "3 x 900" and "4 tickets 500 each" are sums of their own.
  const per = /^\s*(?:each|per\s+(?:head|person|piece|night|day)|apiece)(?![a-z])/i;
  const label = (a: Found) => AFTER_IS_MONTH.test(line.slice(a.end)) || BEFORE_IS_MONTH.test(line.slice(0, a.start)) || (/(?:^|\s)(?:at|room|day|no|on)\.?\s*$/i.test(line.slice(0, a.start)) && !/^\s*(?:nights?|days?|people|log|persons?|plates?|bikes?|tickets?|rooms?)(?![a-z])/i.test(line.slice(a.end)));
  for (let i = 0; i + 1 < all.length; i++) {
    const times = /^\s*(?:[a-z]+\s+)?[x×*]\s*$/i.test(line.slice(all[i].end, all[i + 1].start)), swap = times && /^(\d[\d,]*|[\d.]+\s?k)$/i.test(all[i].raw.split("+").pop()!.trim()) && !/^\d{1,3}$/.test(all[i].raw.split("+").pop()!.trim()), n = all[swap ? i + 1 : i], p = all[swap ? i : i + 1], each = per.exec(line.slice(p.end));
    if (!(times || each) || n.marked || !/^\d{1,3}$/.test(n.raw) || p.value === null) continue;
    if (!times && label(n)) { if (each) return { ...p, end: p.end + each[0].length }; continue; } // "room 203 1500 each"
    // "3 x 900 + 200": only the term beside the x is multiplied.
    const terms = p.raw.split("+").map((t) => minor(t) ?? 0), beside = terms[swap ? terms.length - 1 : 0];
    const value = times ? p.value - beside + Number(n.raw) * beside : Number(n.raw) * p.value;
    if (times && all.some((b) => b !== n && b !== p && /^[\d,.]{1,7}$/.test(b.raw) && (b.value ?? 0) > value)) continue; // "4 x 4 jeep 5000"
    return { ...p, start: times ? all[i].start : p.start, end: (times ? all[i + 1].end : p.end) + (each ? each[0].length : 0), value: value > MAX ? null : value };
  }
  // "1500 per person 4 people", "20 each 5 people"
  for (let i = 0; i + 1 < all.length; i++) {
    const [p, n] = [all[i], all[i + 1]], between = line.slice(p.end, n.start), each = per.exec(between);
    if (!each || between.slice(each[0].length).trim() || !/^\d{1,3}$/.test(n.raw) || p.value === null || !/^\s*(?:people|persons?|log|heads?|pax|of us|friends|seats|tickets?|plates?|nights?|days?|rooms?)(?![a-z])/i.test(line.slice(n.end))) continue;
    const value = Number(n.raw) * p.value;
    return { ...p, end: p.end + each[0].length, value: value > MAX ? null : value };
  }
  const marked = all.find((a) => a.marked);
  if (marked) return marked;
  // With several numbers about, rule out the ones that are clearly something else.
  let keep = all;
  const drop = (f: (a: Found) => boolean) => { const left = keep.filter((a) => !f(a)); if (left.length) keep = left; };
  drop((a) => /^\d{1,2}$/.test(a.raw) && (AFTER_IS_MONTH.test(line.slice(a.end)) || BEFORE_IS_MONTH.test(line.slice(0, a.start)))); // 31 dec
  drop((a) => /^\d{7,}$/.test(a.raw) || (/^\d{5}$/.test(a.raw) && all.some((b) => b !== a && /^\d{5}$/.test(b.raw) && (/^\s*$/.test(line.slice(a.end, b.start)) || /^\s*$/.test(line.slice(b.end, a.start))) && Math.abs(a.start - b.start) < 8))); // phone, PNR
  drop((a) => /(?:^|\s)(?:room|seat|table|terminal|gate|hp|no)\.?\s*$/i.test(line.slice(0, a.start))); // "hotel 1500 room 203"
  if (keep.some((a) => (a.value ?? 0) > 3100 && !/^20[2-3]\d$/.test(a.raw))) drop((a) => /^20[2-3]\d$/.test(a.raw)); // a year
  if (keep.some((a) => (a.value ?? 0) > 3100)) drop((a) => a.value !== null && a.value <= 3100 && !/[k+]|la/i.test(a.raw)); // "2 rooms 4500": a count, a time or a day
  if (keep.length === 1) return keep[0];
  const first = keep.find((a) => !line.slice(0, a.start).trim());
  const last = keep.find((a) => !line.slice(a.end).replace(/[\s,;!?\0]/g, ""));
  if (first && last && (first.value ?? 0) <= 3100 && (last.value ?? 0) > (first.value ?? 0)) return last; // "2 chai 30"
  // "dal 340 naan 120", "gloves 250 + cap 150": a name before every price, so it's a list to add up.
  if (!first && last && keep.every((a, i) => a.value !== null && a.value > 3100 && /[\p{L}]{2}/u.test(line.slice(i ? keep[i - 1].end : 0, a.start)) && !/(?:^|\s)(?:to|or|of|from|till|until)\s*$/i.test(line.slice(0, a.start)))) {
    const value = keep.reduce((t, a) => t + a.value!, 0);
    return { ...last, value: value > MAX ? null : value };
  }
  return first ?? last ?? null;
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

// A name list may be followed by one of these: "with dev to airport".
const ONWARD = new Set(["at", "to", "from", "on", "in", "near", "yesterday", "today", "tonight", "tomorrow", "@"]);
const PRESENT = /(?:^|\s)(?:gifts?|presents?|birthday|bday|cake|farewell|surprise|party|flowers)(?![a-z])/i; // "gift for dev" isn't Dev's bill

/** "with dev, purva and netal" includes me; "for dev and purva" doesn't; "without dev" is everyone else. Every word must be a name. */
function takePeople(line: string, me: PersonId, names: Finder, pool: PersonId[]): { line: string; people: PersonId[] } | null {
  const t = tokens(line);
  for (let i = 0; i < t.length; i++) {
    const without = t[i].word === "without" || t[i].word === "except";
    if (t[i].word !== "with" && t[i].word !== "for" && !without) continue;
    const ids = new Set<PersonId>();
    let j = i + 1;
    while (j < t.length && t[j].word !== CUT) {
      if (JOIN.has(t[j].word)) { if (!ids.size) break; j++; continue; }
      const hit = names.at(t, j, ["me"]);
      if (!hit) break;
      ids.add(hit.id);
      j += hit.size;
    }
    if (t[i].word === "for" && !ids.has(me) && PRESENT.test(line)) continue;
    if (!ids.size || (j < t.length && t[j].word !== CUT && !ONWARD.has(t[j].word))) continue;
    if (t[i].word === "with") ids.add(me);
    const list = without ? pool.filter((p) => !ids.has(p)) : [...ids];
    if (!list.length) continue;
    return { line: cut(line, t[i].start, t[j - 1].end), people: list.sort((a, b) => a - b) };
  }
  return null;
}

/** "500 to dev", "i paid dev 500", "dev gave me 500": somebody paying somebody back. Nothing else may be in the line. */
function findRepay(line: string, me: PersonId, names: Finder): { from: PersonId; to: PersonId } | null {
  const amount = pickAmount(line);
  if (!amount) return null;
  const t = tokens(`${line.slice(0, amount.start)} ${line.slice(amount.end)}`), gave = new Set(["paid", "gave", "sent", "returned", "repaid", "transferred"]);
  while (t.length && ["back", "cash", "upi", "gpay", "by"].includes(t[t.length - 1].word)) t.pop();
  const whole = (i: number) => { const hit = names.at(t, i, []); return hit && i + hit.size === t.length && hit.id !== me ? hit.id : null; };
  let i = t[0]?.word === "i" ? 1 : 0;
  const verb = gave.has(t[i]?.word ?? "");
  if (verb) i++;
  const to = t[i]?.word === "to" ? whole(i + 1) : verb ? whole(i) : null;
  if (to) return { from: me, to };
  const giver = names.at(t, 0, []);
  if (giver && giver.id !== me && gave.has(t[giver.size]?.word ?? "") && t[giver.size + 1]?.word === "me" && t.length === giver.size + 2) return { from: giver.id, to: me };
  return null;
}

// ---- category ----
const WORDS: [Category, string][] = [
  ["food", `food, breakfast, brunch, lunch, dinner, supper, snack, meal, tiffin, maggi, maggie, dhaba, momo, thali, paratha, parantha, khana, nashta,
    dosa, idli, vada, samosa, pakora, pakoda, bhajiya, pav bhaji, vada pav, misal, poha, upma, biryani, pulao, fried rice, pizza, burger, sandwich, pasta, noodle, thukpa,
    siddu, trout, fish, rajma, chole, chole bhature, kulcha, soup, chicken, mutton, paneer, omelette, omlette, egg roll, roll, frankie, kebab, kabab, tikka, tandoori, curry,
    naan, roti, rice, rice plate, dal makhani, chaat, pani puri, golgappa, sev puri, bhel, manchurian, starter, ice cream, icecream, kulfi, dessert, cake, pastry, brownie, waffle, donut,
    sweets, mithai, jalebi, gulab jamun, chocolate, biscuit, cookie, restaurant, cafe, swiggy, zomato, eatsure, dominos, mcdonalds, mcd, kfc, subway, haldiram, bakery, room service,
    barbeque, bbq, chips, kurkure, lays, popcorn, french fries, fries, buffet, canteen, takeaway`],
  ["drinks", `drink, tea, chai, coffee, cappuccino, latte, espresso, cold coffee, hot chocolate, green tea, lemon tea, iced tea, ice tea, kahwa, starbucks, ccd, third wave, blue tokai, tapri,
    lassi, chaas, buttermilk, nimbu pani, lemonade, lime soda, sugarcane juice, juice, shake, milkshake, smoothie, mojito, mocktail, cocktail, cold drink, soft drink, soda, coke, coca cola, pepsi,
    sprite, thums up, fanta, limca, maaza, frooti, red bull, redbull, energy drink, water, water bottle, mineral water, bisleri, coconut water, nariyal pani,
    beer, kingfisher, bira, budweiser, wine, whisky, whiskey, scotch, rum, old monk, vodka, gin, tequila, brandy, champagne, breezer, alcohol, liquor, daru, daaru, booze, peg, pint, shots,
    bar, pub, brewery, theka, wine shop`],
  ["groceries", `grocery, groceries, kirana, blinkit, zepto, instamart, bigbasket, dmart, d mart, supermarket, vegetable, veggies, sabzi, fruit,
    milk, bread, egg, atta, dal, ration, curd, dahi, cheese, butter, banana, apple, orange, onion, potato, tomato, oil, sugar, dry fruits, tissue, toilet paper, soap, shampoo, toothpaste, toiletries, detergent, garbage bags, charcoal, firewood, ice cubes, disposables, paper plates`],
  ["travel", `travel, cab, taxi, auto, rickshaw, ola, uber, rapido, indrive, blablacar, tempo, tempo traveller, traveller, volvo, bus, hrtc, train,
    irctc, metro, local train, flight, indigo, airport, boarding, baggage, luggage, porter, driver, parking, car rental, car rent, bike rent,
    bike rental, scooter, scooty, zoomcar, self drive, jeep, sumo, ferry, toll, fastag, train ticket, bus ticket, flight ticket, visa, ride, fare, innova, ertiga, thar, bike, bike taxi, rental, vande bharat, rajdhani, redbus, makemytrip, mmt, ixigo, spicejet, air india, vistara, akasa, tatkal, car wash, puncture, shuttle, sleeper bus, boat`],
  ["fuel", `fuel, petrol, diesel, cng, petrol pump, ev charging, indian oil, bharat petroleum, refuel, tank full, full tank`],
  ["stay", `stay, hotel, hostel, zostel, airbnb, oyo, homestay, resort, room, villa, cottage, guest house, guesthouse, lodge, dorm, tent, camp,
    camping, campsite, check in, booking com, extra bed, heater, room heater, mattress, igloo, chalet, caretaker, early check in, late checkout`],
  ["rent", "rent, house rent, flat rent, room rent, deposit, brokerage"],
  ["bills", `bill, wifi, wi fi, internet, broadband, recharge, sim, sim card, electricity, light bill, water bill, water tanker, gas, gas cylinder,
    cylinder, lpg, maintenance, maid, cook, netflix, hotstar, spotify, subscription, airtel, jio, insurance, phone bill, postpaid, prepaid, data pack, mobile recharge, bijli, youtube premium, laundry, dry cleaning, cleaning`],
  ["fun", `fun, movie, cinema, pvr, inox, concert, party, club, game, bowling, paragliding, rafting, river rafting, ski, skiing, snow bike,
    snowbike, snowmobile, snow tube, sledge, sledging, snow scooter, zipline, zip line, zorbing, bungee, ropeway, cable car, atv, rohtang, solang,
    atal tunnel, sissu, kasol, trek, trekking, hike, guide, bonfire, hookah, museum, temple, sightseeing, permit, rohtang permit, photographer,
    safari, activity, activities, adventure, game zone, gaming, turf, cricket, football, badminton, pool, snooker, karaoke, dj, show, standup, amusement park, water park, camera rental, gopro, skating, ice skating, horse ride, yak, yak ride, hadimba, museum ticket, crackers, fireworks, board game`],
  ["shopping", `shopping, clothes, shirt, shoes, boots, snow boots, snow suit, jacket, gloves, socks, cap, beanie, muffler, shawl, sweater, thermals,
    woollens, woolens, woollen, souvenir, mall, mall road, amazon, flipkart, myntra, meesho, sunglasses, jeans, tshirt, t shirt, hoodie, pants, trousers, dress, kurta, saree, bag, backpack, charger, power bank, earphones, headphones, raincoat, umbrella, slippers, sandals, watch, perfume, cosmetics, makeup, decathlon, zara, ajio, zudio, westside, magnet, keychain, handicraft`],
  ["health", `medicine, medical, pharmacy, chemist, doctor, hospital, clinic, tablet, first aid, oxygen, oxygen can, ors, crocin, dolo, diamox,
    sunscreen, bandage, gym, apollo, paracetamol, vomiting tablet, avomine, band aid, ointment, checkup, blood test, x ray, dentist, physio, mask, sanitizer, sanitiser, moov, volini, vicks, strepsils`],
  ["gifts", `gift, present, bouquet, flowers, birthday, birthday gift, donation, shagun, wedding gift, rakhi, diwali gift, charity`],
  ["work", `office, work, stationery, printout, print, domain, hosting, software, laptop, coworking, client, freelancer, visiting card, banner, standee, flex printing, courier, xerox, photocopy, notebook, figma, canva, chatgpt, claude`],
];
// Only decides when nothing more telling is there: "train tickets" is travel, "tickets" alone is fun.
const WEAK: [Category, string][] = [["fun", "ticket, entry, entry fee, entry ticket, pass"]];

const table = (list: [Category, string][]) =>
  new Map(list.flatMap(([c, words]) => words.split(",").map((w) => [w.trim().replace(/\s+/g, " "), c] as const)));
const STRONG = table(WORDS), FAINT = table(WEAK);
// For small slips: "cofee", "petrl", "restaurent". One letter out, and only in longer words.
const SPELT = [...STRONG].filter(([k]) => k.length >= 5 && !k.includes(" "));
function oneOut(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0, j = 0;
  while (i < a.length && a[i] === b[i]) i++;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const x = a.length - i - j, y = b.length - i - j;
  return (x <= 1 && y <= 1) || (x === 2 && y === 2 && a[i] === b[i + 1] && a[i + 1] === b[i]);
}
function nearly(words: string[]): Category | null {
  for (const w of [...words].reverse()) if (w.length >= 5) { const hit = SPELT.find(([k]) => k[0] === w[0] && oneOut(w, k)); if (hit) return hit[1]; }
  return null;
}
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
const MEALS = new Set(["breakfast", "brunch", "lunch", "dinner", "supper", "snack", "snacks", "food", "meal", "meals"]);
export function guessCategory(text: string): Category | null {
  const words = text.toLowerCase().replace(/['’]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  // What comes before "at", "to" or "for" says more: "dinner at hotel", "cab to airport".
  const turn = words.findIndex((w, i) => i > 0 && ["at", "to", "from", "for", "near", "in", "on"].includes(w));
  const head = turn > 0 ? words.slice(0, turn) : words, rest = turn > 0 ? words.slice(turn + 1) : [];
  const hit = lookUp(words, new Map([["check in", "stay"]])) ?? lookUp(head, STRONG) ?? lookUp(rest, STRONG) ?? lookUp(words, FAINT) ?? nearly(words);
  // "dinner with drinks" is a dinner.
  return hit === "drinks" && words.some((w) => MEALS.has(w)) ? "food" : hit;
}

// ---- the whole line ----
export function parseQuick(line: string, opts: { me: PersonId; pool: { id: PersonId; name: string }[] }): Quick {
  const names = nameFinder(opts.me, opts.pool);
  let rest = line.replace(/(^|\s)(\d[\d,]*(?:\.\d+)?)[x×*](\d[\d,]*(?:\.\d+)?)(?=$|\s)/gi, (m, s, a, b) => (a.length + b.length > 2 ? `${s}${a} x ${b}` : m)) // 800x2, but not 4x4
    .replace(/\0/g, " ").replace(/\s+/g, " ").trim();
  const opening = rest.toLowerCase(), repay = findRepay(rest, opts.me, names);
  let payer: PersonId | null = null, people: PersonId[] | null = null;
  const phrases = () => {
    const p = payer === null ? takePayer(rest, names) : null;
    if (p) { payer = p.payer; rest = p.line; }
    const w = people === null ? takePeople(rest, opts.me, names, opts.pool.map((p) => p.id)) : null;
    if (w) { people = w.people; rest = w.line; }
  };
  phrases(); // first, so "3 pizzas 900 with dev" still ends in its price
  const found = pickAmount(rest);
  if (found) {
    rest = `${rest.slice(0, found.start)} ${rest.slice(found.end)}`;
    phrases(); // again, for "dinner with dev 1200"
  }
  const by = tokens(rest), at = by.findIndex((t, i) => t.word === "paid" && by[i + 1]?.word === "by" && !!names.at(by, i + 2, ["me"]));
  let text = rest.replace(/\0/g, " ").replace(/\s+/g, " ").replace(/^[\s,;:&+–-]+|[\s,;:&+–-]+$/g, "").replace(/\s+([,;])/g, "$1");
  const how = /(?:^|\s)(?:paid\s+)?(?:(?:by|via|in|with|on|through)\s+)?(upi|g\s?pay|google\s?pay|phone\s?pe|paytm|bhim|cash)$/i.exec(text);
  if (how) text = text.slice(0, how.index).replace(/[\s,;:&+–-]+$/g, "");
  // "900 for cab" and "i paid 900 on cab" are about the cab.
  const lead = /^(for|on)\s+(?=\S)/i.exec(text);
  if (lead && !opening.startsWith(lead[0].toLowerCase())) text = text.slice(lead[0].length);
  text = text.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  return { amount: found?.value || null, currency: found?.currency ?? null, text, category: guessCategory(text), payer, people, repay, via: !how ? null : /cash/i.test(how[1]) ? "cash" : "upi", several: payer === null && at >= 0 };
}
