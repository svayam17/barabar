import { createHash } from "node:crypto";
import type { Action, Amounts, Category, Currency, Expense, Group, Repeat, Split, State, Via } from "./types.ts";
import { computeShares, netsOf, pairDebts } from "./split.ts";
import { CATEGORIES, CURRENCIES } from "./format.ts";
import { HOME, MAX_PEOPLE, newCode, space } from "./space.ts";
import { pool, tx, type Db } from "./db.ts";
import { HttpError } from "./http.ts";
import { clearPinTries, countPinTry, hashPin, isAdmin, pinMatches, sessionCookie, signedOut } from "./auth.ts";

// ---------- input checks ----------
type Raw = Record<string, unknown>;
const bad = (m: string) => new HttpError(400, m);
const obj = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const uuid = (v: unknown, what: string) => {
  if (typeof v !== "string" || !UUID.test(v)) throw new HttpError(404, `That ${what} isn't there any more.`);
  return v.toLowerCase();
};
const text = (v: unknown, max: number, what: string, required = true) => {
  if (v !== undefined && typeof v !== "string") throw bad(`${what} must be text.`);
  const t = ((v as string) ?? "").replace(/\u0000/g, "").trim();
  if (required && !t) throw bad(`${what} can't be empty.`);
  if (t.length > max) throw bad(`${what} can be up to ${max} characters.`);
  return t;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], message: string): T => {
  if (!list.includes(v as T)) throw bad(message);
  return v as T;
};
const currencyOf = (v: unknown) => oneOf<Currency>(v, CURRENCIES, "Choose a currency from the list.");
const isPerson = (n: number) => space().people.has(n);
const person = (v: unknown) => {
  if (typeof v !== "number" || !isPerson(v)) throw bad("Choose people from the list.");
  return v;
};
const personList = (v: unknown) => {
  if (!Array.isArray(v)) throw bad("Choose people from the list.");
  return [...new Set(v.map(person))].sort((a, b) => a - b);
};
const MAX = 99_999_999_999;
const amountOf = (v: unknown) => {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v <= 0) throw bad("Enter an amount above zero.");
  if (v > MAX) throw bad("That amount is too large.");
  return v;
};
const amounts = (v: unknown, whole: boolean, max: number): Amounts => {
  const out: Amounts = {};
  for (const [k, n] of Object.entries(obj(v))) {
    if (!isPerson(Number(k))) throw bad("Choose people from the list.");
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > max || (whole && !Number.isInteger(n)))
      throw bad("One of the amounts isn't valid.");
    if (n > 0) out[Number(k)] = n;
  }
  return out;
};
const dateOf = (v: unknown) => {
  if (typeof v !== "string" || !/^20\d\d-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v)) || new Date(v).toISOString().slice(0, 10) !== v)
    throw bad("Choose a valid date.");
  return v;
};
function splitOf(v: unknown): Split {
  const s = obj(v);
  switch (s.mode) {
    case "equal": return { mode: "equal", people: personList(s.people) };
    case "exact": return { mode: "exact", values: amounts(s.values, true, MAX) };
    case "percent": return { mode: "percent", values: amounts(s.values, true, 10000) };
    case "shares": return { mode: "shares", values: amounts(s.values, false, 1000) };
    case "adjust": return { mode: "adjust", people: personList(s.people), values: amounts(s.values, true, MAX) };
    case "items": {
      if (!Array.isArray(s.items) || !s.items.length) throw bad("Add at least one item.");
      if (s.items.length > 100) throw bad("One bill can have up to 100 items.");
      return { mode: "items", items: s.items.map(obj).map((i) => ({
        name: text(i.name, 80, "Item name", false), amount: amountOf(i.amount), people: personList(i.people),
      })) };
    }
    default: throw bad("Choose how to split this.");
  }
}
/** undefined leaves the receipt alone, null removes it. */
function receiptOf(v: unknown): Buffer | null | undefined {
  if (v === undefined || v === null) return v;
  const m = typeof v === "string" ? /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(v) : null;
  const data = m ? Buffer.from(m[1], "base64") : null;
  if (!data || data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw bad("The receipt must be a JPEG photo.");
  if (data.length > 1_500_000) throw new HttpError(413, "That photo is too large. Try a smaller one.");
  return data;
}

// ---------- dates ----------
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
export function nextDate(date: string, repeat: Repeat, day: number): string | null {
  const [y, m, d] = date.split("-").map(Number);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  if (repeat === "weekly") return iso(Date.UTC(y, m - 1, d + 7));
  if (repeat === "none") return null;
  const first = repeat === "monthly" ? new Date(Date.UTC(y, m, 1)) : new Date(Date.UTC(y + 1, m - 1, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return iso(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(day, last)));
}

// ---------- rows and permissions ----------
interface ExpenseRow { currency: Currency;
  id: string; version: number; kind: Expense["kind"]; group_id: string | null; description: string; date: string;
  payers: Amounts; shares: Amounts; participants: number[]; repeat: Repeat; repeat_day: number | null; next_date: string | null; series: string | null;
  has_receipt: boolean; created_by: number; deleted: boolean;
}
interface GroupRow { id: string; name: string; members: number[]; archived: boolean; simplify: boolean }

const nameOf = (id: number) => space().people.get(id) ?? "Someone";
const peopleIn = (...maps: Amounts[]) => [...new Set(maps.flatMap((m) => Object.keys(m).map(Number)))].sort((a, b) => a - b);

async function myGroup(db: Db, me: number, id: string, lock: "share" | "update"): Promise<GroupRow> {
  const { rows } = await db.query(`select id, name, members, archived, simplify from groups where id = $1 for ${lock}`, [id]);
  if (!rows[0] || !rows[0].members.includes(me)) throw new HttpError(404, "That group isn't there any more.");
  return rows[0];
}
async function myExpense(db: Db, me: number, id: string): Promise<{ e: ExpenseRow; group: GroupRow | null }> {
  const gone = new HttpError(404, "That expense isn't there any more.");
  const e: ExpenseRow | undefined = (await db.query("select * from expenses where id = $1 for update", [id])).rows[0];
  if (!e) throw gone;
  if (!e.group_id) {
    if (!e.participants.includes(me) && e.created_by !== me) throw gone;
    return { e, group: null };
  }
  return { e, group: await myGroup(db, me, e.group_id, "share").catch(() => { throw gone; }) };
}
/** People who left a group left it settled, so nothing may quietly change their balance. */
function guardLeavers(e: ExpenseRow, group: GroupRow | null) {
  const left = group ? e.participants.find((p) => !group.members.includes(p)) : undefined;
  if (left) throw new HttpError(409, `${nameOf(left)} has left this group. Add them back to change this expense.`);
}
const log = (db: Db, by: number, type: string, groupId: string | null, expenseId: string | null, body: string) =>
  db.query("insert into activity (by_id, type, group_id, expense_id, body) values ($1,$2,$3,$4,$5)", [by, type, groupId, expenseId, body]);

// ---------- actions ----------
export interface Done { id?: string; cookies?: string[] }

async function saveExpense(me: number, raw: Raw): Promise<Done> {
  const id = raw.id === undefined ? null : uuid(raw.id, "expense");
  const key = id || raw.key === undefined ? null : uuid(raw.key, "expense");
  const groupId = raw.groupId === null || raw.groupId === undefined ? null : uuid(raw.groupId, "group");
  const description = text(raw.description, 120, "Description");
  const notes = text(raw.notes, 1000, "Notes", false);
  const category = oneOf<Category>(raw.category, CATEGORIES.map((c) => c.id), "Choose a category from the list.");
  const currency = currencyOf(raw.currency);
  const amount = amountOf(raw.amount);
  const date = dateOf(raw.date);
  const repeat = oneOf<Repeat>(raw.repeat, ["none", "weekly", "monthly", "yearly"], "Choose how often this repeats.");
  const via = raw.via === undefined || raw.via === null ? null : oneOf<Via>(raw.via, ["upi", "cash"], "Choose UPI or cash.");
  const receipt = receiptOf(raw.receipt);
  const payers = amounts(raw.payers, true, MAX);
  const paid = Object.values(payers).reduce((s, v) => s + v, 0);
  if (paid !== amount) throw bad("What people paid doesn't add up to the total.");
  const split = splitOf(raw.split);
  let shares: Amounts;
  try { shares = computeShares(amount, split); } catch (e) { throw bad((e as Error).message); }
  if (Object.values(shares).reduce((s, v) => s + v, 0) !== amount || Object.values(shares).some((v) => !(v > 0)))
    throw bad("This split doesn't add up to the total.");
  const participants = peopleIn(payers, shares);
  if (!id && !groupId && !participants.includes(me)) throw new HttpError(403, "Outside a group you can only add expenses you're part of.");

  return tx(async (db) => {
    let old: ExpenseRow | null = null;
    let oldGroup: GroupRow | null = null;
    if (id) {
      ({ e: old, group: oldGroup } = await myExpense(db, me, id));
      if (old.kind === "settlement") throw bad("Payments can't be edited. Delete this one and record it again.");
      if (old.deleted) throw new HttpError(409, "This expense was deleted. Restore it first.");
      if (raw.version !== old.version) throw new HttpError(409, "Someone else changed this expense. Reopen it to see the latest.");
      if (old.group_id !== groupId) guardLeavers(old, oldGroup);
    }
    const group = !groupId ? null : oldGroup?.id === groupId ? oldGroup : await myGroup(db, me, groupId, "share");
    if (group) {
      if (group.archived) throw new HttpError(409, "This group is archived. Restore it first.");
      const outside = [...new Set([...participants, ...(old?.participants ?? [])])].filter((p) => !group.members.includes(p));
      for (const p of outside) {
        if (old?.group_id !== group.id || !old.participants.includes(p)) throw bad(`${nameOf(p)} isn't in this group.`);
        // Anyone's change moves who owes whom, the person who left included.
        if (old.currency !== currency || [...participants, ...old.participants].some((x) => (old.payers[x] ?? 0) !== (payers[x] ?? 0) || (old.shares[x] ?? 0) !== (shares[x] ?? 0))) guardLeavers(old, group);
      }
    }
    if (old?.series && old.repeat === "none" && repeat !== "none") {
      const { rows: live } = await db.query("select date from expenses where series = $1 and id <> $2 and date > $3 and not deleted order by date desc limit 1", [old.series, id, old.date]);
      if (live[0]) throw new HttpError(409, `There's a newer one from ${live[0].date.split("-").reverse().join("/")}. Set the repeat on that one, or this would add it twice.`);
    }
    const keepRepeat = old && old.repeat === repeat && old.date === date;
    const repeatDay = keepRepeat ? old!.repeat_day : repeat === "none" ? null : Number(date.slice(8));
    const next = keepRepeat ? old!.next_date : nextDate(date, repeat, Number(date.slice(8)));
    const hasReceipt = receipt === undefined ? !!old?.has_receipt : receipt !== null;
    const values = [groupId, description, category, currency, amount, date, JSON.stringify(payers), JSON.stringify(shares),
      JSON.stringify(split), participants, notes, repeat, repeatDay, next, hasReceipt, via];
    const { rows } = old
      ? await db.query(`update expenses set group_id=$1, description=$2, category=$3, currency=$4, amount=$5, date=$6, payers=$7,
          shares=$8, split=$9, participants=$10, notes=$11, repeat=$12, repeat_day=$13, next_date=$14, has_receipt=$15, paid_via=$16,
          version=version+1, updated_at=now() where id=$17 returning id`, [...values, id])
      : await db.query(`insert into expenses (group_id, description, category, currency, amount, date, payers, shares, split,
          participants, notes, repeat, repeat_day, next_date, has_receipt, paid_via, kind, created_by, id)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'expense',$17,coalesce($18::uuid, gen_random_uuid()))
          on conflict (id) do nothing returning id`, [...values, me, key]);
    if (!rows[0]) { // the same save arriving again: the first one counted
      const { rows: same } = await db.query("select 1 from expenses where id = $1 and created_by = $2", [key, me]);
      if (!same[0]) throw bad("That didn't save. Try again.");
      return { id: key! };
    }
    const eid: string = rows[0].id;
    if (receipt) await db.query("insert into receipts values ($1,$2) on conflict (expense_id) do update set data = excluded.data", [eid, receipt]);
    if (receipt === null && old) await db.query("delete from receipts where expense_id = $1", [eid]);
    await log(db, me, old ? "expense_edited" : "expense_added", groupId, eid, description);
    return { id: eid };
  });
}

const setDeleted = (me: number, rawId: unknown, deleted: boolean): Promise<Done> => tx(async (db) => {
  const { e, group } = await myExpense(db, me, uuid(rawId, "expense"));
  if (e.deleted !== deleted) {
    guardLeavers(e, group);
    await db.query("update expenses set deleted = $2, version = version + 1, updated_at = now() where id = $1", [e.id, deleted]);
    // Another copy may have taken over the repeat while this one was gone.
    if (!deleted && e.series && e.repeat !== "none") await db.query(`update expenses set repeat = 'none', repeat_day = null, next_date = null where id = $1
      and exists (select 1 from expenses x where x.series = $2 and x.id <> $1 and not x.deleted and x.repeat <> 'none')`, [e.id, e.series]);
    await log(db, me, deleted ? "expense_deleted" : "expense_restored", e.group_id, e.id, e.description);
  }
  return { id: e.id };
});

async function settle(me: number, a: Raw): Promise<Done> {
  if (!Array.isArray(a.payments) || !a.payments.length) throw bad("Add a payment to record.");
  if (a.payments.length > 50) throw bad("Record up to 50 payments at a time.");
  const date = dateOf(a.date), notes = text(a.notes, 1000, "Notes", false);
  const payments = a.payments.map(obj).map((p) => ({
    from: person(p.from), to: person(p.to), amount: amountOf(p.amount), currency: currencyOf(p.currency),
    groupId: p.groupId === null || p.groupId === undefined ? null : uuid(p.groupId, "group"),
  })).sort((x, y) => (x.groupId ?? "").localeCompare(y.groupId ?? ""));
  const key = a.key === undefined ? null : uuid(a.key, "payment");
  return tx(async (db) => {
    if (key) { // the same save arriving again: the first one counted
      const { rows } = await db.query("select created_by from expenses where id = $1", [key]);
      if (rows[0]?.created_by === me) return { id: key };
      if (rows[0]) throw bad("That didn't save. Try again.");
    }
    let id: string | undefined;
    for (const p of payments) {
      if (p.from === p.to) throw bad("Choose two different people.");
      if (p.groupId) {
        const group = await myGroup(db, me, p.groupId, "share");
        for (const who of [p.from, p.to]) if (!group.members.includes(who)) throw bad(`${nameOf(who)} isn't in this group.`);
      } else if (p.from !== me && p.to !== me) throw new HttpError(403, "You can only record payments you made or received.");
      // Both people often record the same payment. Lock the pair so two at once can't slip past each other.
      await db.query("select pg_advisory_xact_lock(724302, $1)", [Math.min(p.from, p.to) * 100 + Math.max(p.from, p.to)]);
      if (a.sure !== true) {
        const { rows: twin } = await db.query(`select created_by from expenses where kind = 'settlement' and not deleted and group_id is not distinct from $1 and currency = $2
          and amount = $3 and payers ? $4 and shares ? $5 and created_at > now() - interval '2 days' limit 1`, [p.groupId, p.currency, p.amount, String(p.from), String(p.to)]);
        if (twin[0]) throw new HttpError(409, `${twin[0].created_by === me ? "You" : nameOf(twin[0].created_by)} already recorded this payment. Record it again only if the money was paid twice.`, true);
      }
      const { rows } = await db.query(`insert into expenses (kind, group_id, description, category, currency, amount, date, payers, shares, participants, notes, created_by, id)
        values ('settlement',$1,'Payment','other',$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10::uuid, gen_random_uuid())) returning id`,
        [p.groupId, p.currency, p.amount, date, JSON.stringify({ [p.from]: p.amount }), JSON.stringify({ [p.to]: p.amount }),
          [p.from, p.to].sort((x, y) => x - y), notes, me, id ? null : key]);
      id ??= rows[0].id as string;
      await log(db, me, "settled", p.groupId, rows[0].id, "Payment");
    }
    return { id };
  });
}

async function saveGroup(me: number, raw: Raw): Promise<Done> {
  const id = raw.id === undefined ? null : uuid(raw.id, "group");
  const name = text(raw.name, 60, "Group name");
  const color = oneOf<Group["color"]>(raw.color, ["blue", "red", "yellow", "black"], "Choose a colour from the list.");
  const currency = currencyOf(raw.currency);
  const simplify = raw.simplify === true;
  const members = personList(raw.members);
  if (!members.includes(me)) throw bad("You need to stay in the group.");
  if (!id && members.length < 2) throw bad("Choose at least one other person.");
  return tx(async (db) => {
    if (!id) {
      const { rows } = await db.query("insert into groups (name, color, members, simplify, currency, created_by) values ($1,$2,$3,$4,$5,$6) returning id",
        [name, color, members, simplify, currency, me]);
      await log(db, me, "group_created", rows[0].id, null, name);
      return { id: rows[0].id };
    }
    const old = await myGroup(db, me, id, "update");
    if (raw.seen !== undefined && [...personList(raw.seen)].sort().join() !== [...old.members].sort().join())
      throw new HttpError(409, "Someone else just changed who's in this group. Open it again to see the latest.");
    const leaving = old.members.filter((m) => !members.includes(m));
    if (old.simplify && !simplify) {
      const { rows } = await db.query("select currency, payers, shares from expenses where group_id = $1 and not deleted", [id]);
      for (const cur of new Set(rows.map((r) => r.currency))) {
        const gone = pairDebts(rows.filter((r) => r.currency === cur)).flatMap((d) => [d.from, d.to]).find((p) => !members.includes(p));
        if (gone) throw new HttpError(409, `${nameOf(gone)} left this group settled up, which only works while debts are simplified. Keep Simplify debts on.`);
      }
    }
    if (leaving.length) {
      const { rows } = await db.query("select currency, payers, shares from expenses where group_id = $1 and not deleted", [id]);
      for (const cur of new Set(rows.map((r) => r.currency))) {
        const list = rows.filter((r) => r.currency === cur);
        const nets = netsOf(list), pairs = simplify ? [] : pairDebts(list);
        for (const m of leaving) if (nets[m] || pairs.some((d) => d.from === m || d.to === m))
          throw new HttpError(409, `${nameOf(m)} still has a balance in this group. Settle up first.`);
      }
    }
    await db.query("update groups set name=$2, color=$3, members=$4, simplify=$5, currency=$6 where id=$1", [id, name, color, members, simplify, currency]);
    await log(db, me, "group_edited", id, null, name);
    return { id };
  });
}

export async function perform(me: number, a: Raw): Promise<Done> {
  switch (a.type as Action["type"]) {
    case "saveExpense": return saveExpense(me, obj(a.expense));
    case "deleteExpense": return setDeleted(me, a.id, true);
    case "restoreExpense": return setDeleted(me, a.id, false);
    case "settle": return settle(me, a);
    case "saveGroup": return saveGroup(me, obj(a.group));
    case "comment": {
      const body = text(a.text, 500, "Comment"), id = uuid(a.expenseId, "expense");
      return tx(async (db) => {
        const { e } = await myExpense(db, me, id);
        const { rows } = await db.query("insert into comments (expense_id, by_id, body) values ($1,$2,$3) returning id", [e.id, me, body]);
        await log(db, me, "commented", e.group_id, e.id, body);
        return { id: rows[0].id };
      });
    }
    case "archiveGroup": {
      const id = uuid(a.id, "group"), archived = a.archived === true;
      return tx(async (db) => {
        const group = await myGroup(db, me, id, "update");
        if (group.archived !== archived) {
          await db.query("update groups set archived = $2 where id = $1", [id, archived]);
          await log(db, me, archived ? "group_archived" : "group_restored", id, null, group.name);
        }
        return { id };
      });
    }
    case "setUpi": {
      const upi = text(a.upi, 120, "UPI ID", false);
      if (upi && !/^[a-z0-9._-]{2,}@[a-z][a-z0-9.-]+$/i.test(upi)) throw bad("That doesn't look like a UPI ID. It should be like name@bank.");
      await pool().query("update people set upi = $2 where id = $1", [me, upi || null]);
      return {};
    }
    case "changePin": {
      const next = pinOf(a.next);
      await countPinTry(me);
      const { rows } = await pool().query("select pin_hash from people where id = $1", [me]);
      if (!rows[0]?.pin_hash) throw signedOut();
      if (typeof a.current !== "string" || !(await pinMatches(a.current, rows[0].pin_hash))) throw new HttpError(403, "Your current PIN isn't right.");
      const done = await pool().query("update people set pin_hash = $2, pin_version = pin_version + 1 where id = $1 and pin_hash = $3 returning pin_version",
        [me, await hashPin(next), rows[0].pin_hash]);
      if (!done.rows[0]) throw signedOut();
      await clearPinTries(me);
      return { cookies: [await sessionCookie(me, done.rows[0].pin_version)] };
    }
    case "addPerson": {
      const name = text(a.name, 40, "The name"), here = space();
      if (here.id === HOME) throw new HttpError(403, "This list is fixed. Nobody can be added.");
      if (here.owner !== me) throw new HttpError(403, `Only ${nameOf(here.owner!)} can add people.`);
      return tx(async (db) => {
        await db.query("select 1 from spaces where id = $1 for update", [here.id]);
        const { rows } = await db.query("select name from people where space_id = $1", [here.id]);
        if (rows.length >= MAX_PEOPLE) throw bad(`There can be up to ${MAX_PEOPLE} people.`);
        if (rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) throw bad(`${name} is already here. Add an initial to tell them apart.`);
        const made = await db.query("insert into people (id, space_id, name) values (nextval('new_people'), $1, $2) returning id", [here.id, name]);
        // They join the group everyone started with.
        await db.query("update groups set members = array_append(members, $2) where id = (select group_id from spaces where id = $1)", [here.id, made.rows[0].id]);
        return {};
      });
    }
    case "resetPin": {
      if (!runs(me)) throw new HttpError(403, "Only the admin can reset a PIN.");
      const who = person(a.person);
      await pool().query("update people set pin_hash = null, pin_version = pin_version + 1 where id = $1", [who]);
      await clearPinTries(who);
      return {};
    }
    default: throw bad("That action isn't available.");
  }
}

export function pinOf(v: unknown): string {
  if (typeof v !== "string" || !/^\d{4,6}$/.test(v)) throw bad("Use a PIN of 4 to 6 digits.");
  return v;
}

// ---------- repeats ----------
const DUE = "e.next_date <= $DATE and not e.deleted and not exists (select 1 from groups g where g.id = e.group_id and g.archived)";

async function makeRepeats(date: string) {
  // Each round moves the repeat on to the new copy; the cap keeps one page load quick.
  for (let i = 0; i < 60; i++) {
    const more = await tx(async (db) => {
      const { rows } = await db.query(`select * from expenses e where ${DUE.replace("$DATE", "$1")} order by e.next_date limit 1 for update of e skip locked`, [date]);
      const e = rows[0] as ExpenseRow | undefined;
      if (!e) return false;
      const day = e.repeat_day ?? Number(e.date.slice(8));
      await db.query("update expenses set repeat = 'none', next_date = null, repeat_day = null, series = coalesce(series, id), version = version + 1 where id = $1", [e.id]);
      if (e.group_id) {
        const { rows: g } = await db.query("select members from groups where id = $1 for share", [e.group_id]);
        if (e.participants.some((p) => !g[0].members.includes(p))) return true; // someone left, so the repeat ends
      }
      const copy = await db.query(`insert into expenses (kind, group_id, description, category, currency, amount, date, payers, shares, split, participants, notes, repeat, repeat_day, next_date, created_by, series, paid_via)
        select kind, group_id, description, category, currency, amount, $2, payers, shares, split, participants, notes, $3, $4, $5, created_by, series, paid_via from expenses where id = $1 returning id`,
        [e.id, e.next_date, e.repeat, day, nextDate(e.next_date!, e.repeat, day)]);
      await log(db, e.created_by, "expense_repeated", e.group_id, copy.rows[0].id, e.description);
      return true;
    });
    if (!more) break;
  }
}

/** Who can reset PINs: the admin of the fixed team, or whoever started the group. */
const runs = (me: number) => (space().id === HOME ? isAdmin(me) : space().owner === me);

/** Starts a separate set of people with their first group. Returns the new code and the person who made it. */
export async function createSpace(raw: Raw): Promise<{ code: string; me: number }> {
  const group = text(raw.group, 60, "The group name"), mine = text(raw.name, 40, "Your name"), pin = pinOf(raw.pin);
  if (!Array.isArray(raw.people)) throw bad("Add at least one friend.");
  if (raw.people.length > MAX_PEOPLE) throw bad(`There can be up to ${MAX_PEOPLE} people.`);
  const names = [mine, ...raw.people.map((p) => text(p, 40, "Each name", false)).filter(Boolean)];
  if (names.length < 2) throw bad("Add at least one friend.");
  if (names.length > MAX_PEOPLE) throw bad(`There can be up to ${MAX_PEOPLE} people.`);
  const twice = names.find((n, i) => names.findIndex((m) => m.toLowerCase() === n.toLowerCase()) !== i);
  if (twice) throw bad(`${twice} is there twice. Add an initial to tell them apart.`);
  const hash = await hashPin(pin);
  return tx(async (db) => {
    const code = newCode();
    const id = (await db.query("insert into spaces (name, code) values ($1, $2) returning id", [group, code])).rows[0].id as number;
    const ids: number[] = [];
    for (const n of names) ids.push((await db.query("insert into people (id, space_id, name) values (nextval('new_people'), $1, $2) returning id", [id, n])).rows[0].id);
    await db.query("update people set pin_hash = $2 where id = $1", [ids[0], hash]);
    const g = (await db.query("insert into groups (name, color, members, simplify, currency, created_by) values ($1, 'blue', $2, true, 'INR', $3) returning id", [group, ids, ids[0]])).rows[0].id as string;
    await db.query("update spaces set owner = $2, group_id = $3 where id = $1", [id, ids[0], g]);
    await log(db, ids[0], "group_created", g, null, group);
    return { code, me: ids[0] };
  });
}

// ---------- reading ----------
const STATE_ROW = `
with mine as (select * from groups where $1 = any(members)),
seen as (select * from expenses where group_id in (select id from mine)
  or (group_id is null and (participants @> array[$1::int] or created_by = $1)))
select
 (select pin_version from people where id = $1 and pin_hash is not null) as pin_version,
 (select json_agg(json_build_object('id', id, 'upi', upi, 'joined', pin_hash is not null) order by id) from people where space_id = (select space_id from people where id = $1)) as people,
 (select json_agg(json_build_object('id', id, 'name', name, 'color', color, 'members', members, 'simplify', simplify, 'currency', currency,
    'archived', archived, 'createdBy', created_by, 'createdAt', created_at) order by created_at desc) from mine) as groups,
 (select json_agg(json_build_object('id', s.id, 'version', s.version, 'kind', s.kind, 'groupId', s.group_id, 'description', s.description,
    'category', s.category, 'currency', s.currency, 'amount', s.amount, 'date', s.date, 'payers', s.payers, 'shares', s.shares, 'split', s.split,
    'notes', s.notes, 'repeat', s.repeat, 'via', s.paid_via, 'series', s.series, 'hasReceipt', s.has_receipt, 'comments', coalesce(c.list, '[]'::json), 'createdBy', s.created_by,
    'createdAt', s.created_at, 'updatedAt', s.updated_at, 'deleted', s.deleted) order by s.date desc, s.created_at desc)
  from seen s left join (select expense_id, json_agg(json_build_object('id', id, 'by', by_id, 'text', body, 'at', at) order by at) as list
    from comments group by expense_id) c on c.expense_id = s.id) as expenses,
 (select json_agg(json_build_object('id', id, 'at', at, 'by', by_id, 'type', type, 'groupId', group_id, 'expenseId', expense_id, 'text', body) order by at desc)
  from (select * from activity where group_id in (select id from mine)
    or (group_id is null and expense_id in (select id from seen)) order by at desc limit 150) a) as activity,
 (select count(*)::int from expenses e where ${DUE.replace("$DATE", "$2")}) as due`;
// "print" is a fingerprint of everything in the row, so "has anything changed?" costs a few bytes instead of the whole history.
const STATE = `select t.*, md5(t::text) as print from (${STATE_ROW}) t`;
const PRINT = `select t.pin_version, md5(t::text) as print from (${STATE_ROW}) t`;
const printOf = (row: string, date: string) => {
  const s = space();
  return createHash("sha256").update(JSON.stringify([row, date, s.name, s.code, s.owner, [...s.people]])).digest("base64url").slice(0, 22);
};

/** True when the screen that holds `print` is already up to date. */
export async function upToDate(me: number, pinVersion: number, print: string): Promise<boolean> {
  const date = today(), row = (await pool().query(PRINT, [me, date])).rows[0];
  if (row.pin_version !== pinVersion) throw signedOut();
  return printOf(row.print, date) === print;
}

export async function loadState(me: number, pinVersion: number): Promise<State> {
  const date = today();
  let row = (await pool().query(STATE, [me, date])).rows[0];
  if (row.pin_version !== pinVersion) throw signedOut();
  if (row.due > 0) {
    await makeRepeats(date);
    row = (await pool().query(STATE, [me, date])).rows[0];
  }
  const here = space();
  return {
    print: printOf(row.print, date), me, isAdmin: runs(me), today: date, space: { name: here.name, code: here.code, canAdd: here.owner === me && here.people.size < MAX_PEOPLE },
    people: (row.people as { id: number; upi: string | null; joined: boolean }[]).filter((p) => isPerson(p.id)).map((p) => ({ ...p, name: nameOf(p.id) })),
    groups: row.groups ?? [], expenses: row.expenses ?? [], activity: row.activity ?? [],
  };
}

export const receiptFor = (me: number, id: string) => tx(async (db) => {
  const { e } = await myExpense(db, me, uuid(id, "expense"));
  const { rows } = await db.query("select data from receipts where expense_id = $1", [e.id]);
  if (!rows[0]) throw new HttpError(404, "This expense has no receipt.");
  return rows[0].data as Buffer;
});
