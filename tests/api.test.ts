import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { netsOf } from "../lib/split.ts";
import { TRIP_GROUP, type Action, type ExpenseInput, type State } from "../lib/types.ts";

// Drives the real route handlers against a real (in-process) Postgres.
const PORT = Number(process.env.TEST_DB_PORT ?? 5433);
process.env.DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${PORT}/postgres`;
process.env.TEAM_CODE = "right-code";
process.env.ADMIN_PERSON = "Svayam Shah";
const session = await import("../app/api/session/route.ts");
const state = await import("../app/api/state/route.ts");
const act = await import("../app/api/do/route.ts");
const receipt = await import("../app/api/receipt/[id]/route.ts");
const { pool } = await import("../lib/db.ts");
const { nextDate, today } = await import("../lib/server.ts");

let server: PGLiteSocketServer, db: PGlite;
before(async () => { db = await PGlite.create(); server = new PGLiteSocketServer({ db, port: PORT, host: "127.0.0.1", maxConnections: 10 }); await server.start(); });
after(async () => { await pool().end(); await server.stop(); await db.close(); });

const HOST = "barabar.test";
const own = (s: State) => s.groups.filter((g) => g.id !== TRIP_GROUP); // everyone also has the shared trip
class Browser {
  jar = new Map<string, string>();
  ip = "1.1.1.1";
  req(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) {
    return new Request(`https://${HOST}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: {
      host: HOST, "x-real-ip": this.ip, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "),
      ...(method === "GET" ? {} : { origin: `https://${HOST}`, "content-type": "application/json" }), ...headers } });
  }
  async take(res: Response) {
    for (const c of res.headers.getSetCookie()) { const [k, v] = c.split(";")[0].split("="); v ? this.jar.set(k, v) : this.jar.delete(k); }
    return { status: res.status, body: await res.json() };
  }
  session = async (body?: unknown) => this.take(body ? await session.POST(this.req("/api/session", "POST", body)) : await session.GET(this.req("/api/session")));
  do = async (a: Action | Record<string, unknown>) => this.take(await act.POST(this.req("/api/do", "POST", a)));
  state = async (): Promise<State> => { const r = await this.take(await state.GET(this.req("/api/state"))); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  receipt = (id: string) => receipt.GET(this.req(`/api/receipt/${id}`), { params: Promise.resolve({ id }) });
  async signIn(person: number, pin = "1234") {
    assert.equal((await this.session({ code: "right-code" })).body.step, "person");
    const r = await this.session({ person, pin });
    assert.deepEqual(r.body, { step: "in" });
    return this;
  }
}
const ok = <T extends { status: number; body: { id?: string } }>(r: T) => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.id!; };
const expense = (x: Partial<ExpenseInput>): Action => ({ type: "saveExpense", expense: { groupId: null, description: "Dinner", category: "food", currency: "INR",
  amount: 90000, date: today(), payers: { 1: 90000 }, split: { mode: "equal", people: [1, 2, 3] }, notes: "", repeat: "none", ...x } });
const JPEG = "data:image/jpeg;base64," + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString("base64");

let a: Browser, b: Browser, c: Browser, outsider: Browser, group: string;

test("sign-in: code first, then a name and PIN", async () => {
  const x = new Browser();
  assert.deepEqual((await x.session()).body, { step: "code", create: true });
  const wrong = await x.session({ code: "wrong" });
  assert.equal(wrong.status, 403);
  assert.ok(!JSON.stringify(wrong.body).includes("Mahek"));
  assert.equal((await x.session({ person: 1, pin: "1234" })).status, 401);
  assert.equal((await x.take(await state.GET(x.req("/api/state")))).status, 401);
  assert.equal((await x.session({ code: "right-code" })).body.people.length, 24);
  assert.equal((await x.session({ person: 25, pin: "1234" })).status, 400);
  assert.equal((await x.session({ person: 1, pin: "12" })).status, 400);
  a = await new Browser().signIn(1); b = await new Browser().signIn(2); c = await new Browser().signIn(3); outsider = await new Browser().signIn(4);
  assert.equal((await a.state()).me, 1);
  assert.equal((await b.state()).isAdmin, true);
  assert.equal((await a.state()).isAdmin, false);
});

test("setup step shows when the team code is missing or short", async () => {
  process.env.TEAM_CODE = "abc";
  assert.deepEqual((await new Browser().session()).body, { step: "setup", missing: ["TEAM_CODE"] });
  assert.equal((await a.take(await state.GET(a.req("/api/state")))).status, 401);
  process.env.TEAM_CODE = "right-code";
});

test("wrong codes and PINs are limited", async () => {
  const x = new Browser(); x.ip = "9.9.9.9";
  for (let i = 0; i < 30; i++) assert.equal((await x.session({ code: `no-${i}` })).status, 403);
  assert.equal((await x.session({ code: "right-code" })).status, 429);
  const y = await new Browser().signIn(20, "5555");
  await y.session({ code: "right-code" });
  const tries = await Promise.all(Array.from({ length: 8 }, () => y.session({ person: 20, pin: "0000" })));
  assert.equal(tries.filter((t) => t.status === 403).length, 5);
  assert.equal((await y.session({ person: 20, pin: "5555" })).status, 429);
});

test("other sites, tampered cookies and odd bodies are refused", async () => {
  const send = (h: Record<string, string>) => act.POST(a.req("/api/do", "POST", { type: "setUpi", upi: "" }, h));
  assert.equal((await send({ origin: "https://evil.test" })).status, 403);
  assert.equal((await send({ origin: "https://soconn.in.evil.test" })).status, 403);
  assert.equal((await send({ origin: "https://soconn.in" })).status, 200);
  assert.equal((await send({ "content-type": "text/plain" })).status, 415);
  assert.equal((await a.do({ type: "setUpi", upi: "x".repeat(3_200_000) })).status, 413);
  const t = new Browser(); t.jar.set("bb_session", a.jar.get("bb_session")!.replace(/^1~/, "2~"));
  assert.equal((await t.take(await state.GET(t.req("/api/state")))).status, 401);
  const swap = await new Browser().session({ code: "right-code" }); assert.equal(swap.status, 200);
});

test("groups and expenses stay between the people in them", async () => {
  group = ok(await a.do({ type: "saveGroup", group: { name: "Goa", color: "blue", members: [1, 2, 3], simplify: true, currency: "INR" } }));
  const id = ok(await a.do(expense({ groupId: group, receipt: JPEG })));
  const priv = ok(await a.do(expense({ split: { mode: "equal", people: [1, 2] }, receipt: JPEG })));
  for (const x of [a, b, c]) assert.equal(own(await x.state()).length, 1);
  assert.equal((await b.state()).expenses.length, 2);
  assert.equal((await c.state()).expenses.length, 1);
  assert.equal((await c.receipt(priv)).status, 404);
  const pic = await b.receipt(id);
  assert.equal(pic.headers.get("content-type"), "image/jpeg");
  assert.equal((await pic.arrayBuffer()).byteLength, 8);
  const s = await outsider.state();
  assert.deepEqual([own(s), s.expenses, s.activity], [[], [], []]);
  assert.equal((await outsider.receipt(id)).status, 404);
  assert.equal((await new Browser().receipt(id)).status, 401);
  for (const act of [
    { ...expense({ id, version: 1, groupId: null, payers: { 4: 90000 }, split: { mode: "equal", people: [4] } }) },
    { type: "deleteExpense", id }, { type: "restoreExpense", id }, { type: "comment", expenseId: id, text: "hi" }, expense({ groupId: group }),
    { type: "archiveGroup", id: group, archived: true },
    { type: "saveGroup", group: { id: group, name: "Mine", color: "red", members: [4], simplify: false, currency: "INR" } },
    { type: "settle", payments: [{ from: 2, to: 1, amount: 1, currency: "INR", groupId: group }], date: today(), notes: "" },
  ]) assert.equal((await outsider.do(act)).status, 404, JSON.stringify(act));
  assert.equal((await outsider.do({ type: "settle", payments: [{ from: 2, to: 1, amount: 1, currency: "INR", groupId: null }], date: today(), notes: "" })).status, 403);
  assert.equal((await b.state()).expenses.find((e) => e.id === id)!.description, "Dinner");
});

test("bad expenses are refused with a reason", async () => {
  for (const x of [{ amount: 0 }, { amount: 1.5 }, { payers: { 1: 1 } }, { payers: { 99: 90000 } }, { date: "2026-02-30" }, { currency: "XXX" }, { category: "zzz" },
    { description: " " }, { description: "x".repeat(121) }, { repeat: "daily" }, { split: { mode: "equal", people: [] } }, { split: { mode: "exact", values: { 1: 5 } } },
    { split: { mode: "nope" } }, { receipt: "data:image/svg+xml;base64,AAAA" }, { groupId: group, split: { mode: "equal", people: [1, 4] } }]) {
    const r = await a.do(expense(x as Partial<ExpenseInput>));
    assert.equal(r.status, 400, JSON.stringify(x));
    assert.ok(r.body.error);
  }
  assert.equal((await a.do(expense({ id: "x" }))).status, 404);
  assert.equal((await a.do({ type: "nope" })).status, 400);
});

test("a stale edit is refused, and receipts survive edits until removed", async () => {
  const id = ok(await a.do(expense({ groupId: group, receipt: JPEG })));
  ok(await b.do(expense({ id, version: 1, groupId: group, description: "Lunch" })));
  assert.equal((await a.do(expense({ id, version: 1, groupId: group }))).status, 409);
  let e = (await a.state()).expenses.find((x) => x.id === id)!;
  assert.deepEqual([e.description, e.version, e.hasReceipt], ["Lunch", 2, true]);
  ok(await a.do(expense({ id, version: 2, groupId: group, receipt: null })));
  assert.equal((await a.receipt(id)).status, 404);
  ok(await a.do({ type: "comment", expenseId: id, text: "Thanks" }));
  ok(await a.do({ type: "deleteExpense", id }));
  e = (await b.state()).expenses.find((x) => x.id === id)!;
  assert.equal(e.deleted, true); assert.equal(e.comments[0].text, "Thanks");
  assert.equal((await a.do(expense({ id, version: e.version, groupId: group }))).status, 409);
  ok(await b.do({ type: "restoreExpense", id }));
  assert.equal((await a.state()).expenses.find((x) => x.id === id)!.deleted, false);
  ok(await b.do({ type: "deleteExpense", id }));
});

test("nobody leaves a group while owing; settling up lets them", async () => {
  const drop = { type: "saveGroup", group: { id: group, name: "Goa", color: "blue", members: [1, 2], simplify: true, currency: "INR" } };
  assert.equal((await a.do(drop)).status, 409);
  assert.equal((await a.do({ ...drop, group: { ...drop.group, members: [2, 3] } })).status, 400);
  const pay = ok(await c.do({ type: "settle", payments: [{ from: 3, to: 1, amount: 30000, currency: "INR", groupId: group }], date: today(), notes: "" }));
  const live = (await a.state()).expenses.filter((e) => e.groupId === group && !e.deleted);
  assert.deepEqual(netsOf(live), { 1: 30000, 2: -30000 });
  assert.equal((await a.do(expense({ id: pay, version: 1, groupId: group }))).status, 400);
  ok(await a.do(drop));
  assert.equal(own(await c.state()).length, 0);
  assert.equal((await a.do({ type: "deleteExpense", id: pay })).status, 409);
  const old = live.find((e) => e.kind === "expense")!;
  assert.equal((await a.do(expense({ id: old.id, version: old.version, groupId: group, amount: 60000, payers: { 1: 60000 } }))).status, 409);
  ok(await a.do(expense({ id: old.id, version: old.version, groupId: group, description: "Beach dinner" })));
});

test("monthly repeats catch up once and keep the end of the month", async () => {
  assert.equal(nextDate("2026-01-31", "monthly", 31), "2026-02-28");
  assert.equal(nextDate("2026-02-28", "monthly", 31), "2026-03-31");
  assert.equal(nextDate("2026-12-31", "monthly", 31), "2027-01-31");
  assert.equal(nextDate("2028-02-29", "yearly", 29), "2029-02-28");
  assert.equal(nextDate("2026-12-28", "weekly", 28), "2027-01-04");
  const [y, m] = today().split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 4, 1)).toISOString().slice(0, 10);
  ok(await a.do(expense({ description: "Rent", date: start, repeat: "monthly", split: { mode: "equal", people: [1, 2] } })));
  await Promise.all([a.state(), b.state(), a.state()]);
  const rent = (await a.state()).expenses.filter((e) => e.description === "Rent");
  assert.equal(rent.length, 4);
  assert.deepEqual(rent.map((e) => e.repeat), ["monthly", "none", "none", "none"]);
  assert.equal(new Set(rent.map((e) => e.date)).size, 4);
});

test("PIN change signs out other devices; only the admin resets PINs", async () => {
  const other = await new Browser().signIn(1);
  assert.equal((await a.do({ type: "changePin", current: "0000", next: "4321" })).status, 403);
  ok(await a.do({ type: "changePin", current: "1234", next: "4321" }));
  await a.state();
  assert.equal((await other.session()).body.step, "code");
  assert.equal((await a.do({ type: "resetPin", person: 2 })).status, 403);
  ok(await b.do({ type: "resetPin", person: 1 }));
  assert.equal((await a.session()).body.step, "code");
  await new Browser().signIn(1, "777777");
  assert.equal((await b.do({ type: "setUpi", upi: "nope" })).status, 400);
  ok(await b.do({ type: "setUpi", upi: "svayam@okbank" }));
  assert.equal((await b.state()).people[1].upi, "svayam@okbank");
});

test("everyone is in the trip group, and updating an older database keeps its data", async () => {
  const q = (t: string, v?: unknown[]) => pool().query(t, v);
  const trip = async () => (await q("select name, members, archived from groups where id = $1", [TRIP_GROUP])).rows[0];
  const again = async () => { (globalThis as { __ready?: unknown }).__ready = undefined; await session.GET(new Browser().req("/api/session")); };
  assert.equal((await trip()).name, "Manali trip");
  assert.deepEqual((await trip()).members, Array.from({ length: 24 }, (_, i) => i + 1));
  // An edited trip isn't reset by another start.
  await q("update groups set name = 'Manali 2027' where id = $1", [TRIP_GROUP]);
  await again(); assert.equal((await trip()).name, "Manali 2027");
  // The version already live: no trip group, but real data.
  await q("delete from expenses where group_id = $1", [TRIP_GROUP]); await q("delete from groups where id = $1", [TRIP_GROUP]);
  await q("update app_settings set value = '1-24' where key = 'schema'");
  const counts = async () => (await q("select (select count(*) from expenses) e, (select count(*) from groups where id <> $1) g, (select count(*) from people where pin_hash is not null) p, (select value from app_settings where key='secret') s", [TRIP_GROUP])).rows[0];
  const before = await counts(); assert.ok(Number(before.e) > 0 && Number(before.p) > 0);
  await again();
  assert.deepEqual(await counts(), before); assert.equal((await trip()).members.length, 24);
});

test("the same save sent twice counts once", async () => {
  const key = "11111111-2222-4333-8444-555555555555", save = expense({ key, payers: { 21: 1000 }, amount: 1000, split: { mode: "equal", people: [21, 22] } });
  const x = await new Browser().signIn(21), y = await new Browser().signIn(23);
  assert.equal(ok(await x.do(save)), key);
  assert.equal(ok(await x.do(save)), key);
  assert.equal((await x.state()).expenses.length, 1);
  assert.notEqual((await y.do(save)).status, 200); // someone else's key tells them nothing
});

test("people who left a group can't be given new debts", async () => {
  const [p, q, r] = [await new Browser().signIn(11), await new Browser().signIn(12), await new Browser().signIn(13)], members = [11, 12, 13];
  const g = ok(await p.do({ type: "saveGroup", group: { name: "Left", color: "red", members, simplify: false, currency: "INR" } }));
  const e = { groupId: g, amount: 90000, payers: { 11: 90000 }, split: { mode: "equal" as const, people: members } };
  const id = ok(await p.do(expense(e)));
  ok(await p.do({ type: "settle", date: "2026-12-30", notes: "", payments: [{ from: 13, to: 11, amount: 30000, currency: "INR", groupId: g }] }));
  ok(await p.do({ type: "saveGroup", group: { id: g, name: "Left", color: "red", members: [11, 12], simplify: false, currency: "INR" } }));
  const v = (await p.state()).expenses.find((x) => x.id === id)!.version;
  assert.equal((await p.do(expense({ ...e, id, version: v, currency: "USD" }))).status, 409);
  assert.equal((await p.do(expense({ ...e, id, version: v, payers: { 12: 90000 } }))).status, 409);
  assert.equal((await p.do(expense({ ...e, id, version: v, description: "New name" }))).status, 200);
  void q; void r;
});
test("simplify can't be switched off while it's what keeps someone who left settled", async () => {
  const p = await new Browser().signIn(14), grp = (members: number[], simplify: boolean, id?: string) => p.do({ type: "saveGroup", group: { id, name: "Chain", color: "red", members, simplify, currency: "INR" } });
  const g = ok(await grp([14, 15, 16], true));
  ok(await p.do(expense({ groupId: g, amount: 1000, payers: { 14: 1000 }, split: { mode: "equal", people: [16] } }))); ok(await p.do(expense({ groupId: g, amount: 1000, payers: { 16: 1000 }, split: { mode: "equal", people: [15] } })));
  ok(await grp([14, 15], true, g)); assert.equal((await grp([14, 15], false, g)).status, 409);
});
test("a payment both people record counts once unless they insist; a resend counts once", async () => {
  const p = await new Browser().signIn(17), q = await new Browser().signIn(18), pay = { type: "settle" as const, date: "2026-12-31", notes: "", payments: [{ from: 17, to: 18, amount: 1000, currency: "INR" as const, groupId: null }] };
  const key = "aaaaaaaa-2222-4333-8444-555555555555", count = async () => (await p.state()).expenses.length;
  assert.equal(ok(await p.do({ ...pay, key })), key); assert.equal(ok(await p.do({ ...pay, key })), key); assert.equal(await count(), 1);
  const again = await q.do(pay); assert.equal(again.status, 409); assert.equal((again.body as { confirm?: boolean }).confirm, true); assert.equal(await count(), 1);
  const both = await Promise.all([q.do({ ...pay, payments: [{ ...pay.payments[0], amount: 700 }] }), p.do({ ...pay, payments: [{ ...pay.payments[0], amount: 700 }] })]);
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
  ok(await q.do({ ...pay, sure: true })); assert.equal(await count(), 3);
});
test("an old group form can't undo someone else's change, and nobody makes debts for two others", async () => {
  const p = await new Browser().signIn(19), q = await new Browser().signIn(24), grp = (members: number[], name: string, id?: string, seen?: number[]) => ({ type: "saveGroup" as const, group: { id, name, color: "red" as const, members, simplify: true, currency: "INR" as const, seen } });
  const g = ok(await p.do(grp([19, 24], "Flat"))); ok(await q.do(grp([19, 24, 21], "Flat", g, [19, 24])));
  assert.equal((await p.do(grp([19, 24], "New name", g, [19, 24]))).status, 409); ok(await p.do(grp([19, 24, 21], "New name", g, [21, 24, 19])));
  assert.equal((await p.do(expense({ amount: 500, payers: { 24: 500 }, split: { mode: "equal", people: [21] } }))).status, 403);
});

test("a repeating expense stays one series", async () => {
  const p = await new Browser().signIn(5), back = new Date(Date.now() - 70 * 86400000).toISOString().slice(0, 10);
  const e = { amount: 1000, payers: { 5: 1000 }, split: { mode: "equal" as const, people: [5, 6] }, date: back, description: "Rent" };
  const id = ok(await p.do(expense({ ...e, repeat: "monthly" })));
  const list = (await p.state()).expenses.filter((x) => x.description === "Rent"), first = list.find((x) => x.id === id)!;
  assert.ok(list.length >= 3); assert.equal(list.filter((x) => x.repeat !== "none").length, 1); assert.ok(first.series && list.every((x) => x.series === first.series));
  assert.equal((await p.do(expense({ ...e, id, version: first.version, repeat: "monthly" }))).status, 409);
  const rents = async () => (await p.state()).expenses.filter((x) => x.description.startsWith("Rent")), live = async () => (await rents()).filter((x) => x.repeat !== "none" && !x.deleted);
  const newest = list.find((x) => x.repeat !== "none")!;
  // Copies from before there was a series are tied together by the update.
  await pool().query("update expenses set series = null"); await pool().query("update app_settings set value = '2-24' where key = 'schema'");
  (globalThis as { __ready?: unknown }).__ready = undefined; const tied = await rents(); assert.ok(tied[0].series && tied.every((x) => x.series === tied[0].series));
  // Stopped at the newest, then started again on an old one: refused, or the months between would be added twice.
  ok(await p.do(expense({ ...e, id: newest.id, date: newest.date, version: newest.version, repeat: "none" })));
  assert.equal((await p.do(expense({ ...e, id, version: first.version, repeat: "monthly" }))).status, 409);
  const now = (await rents()).find((x) => x.id === newest.id)!; ok(await p.do(expense({ ...e, id: newest.id, date: newest.date, version: now.version, repeat: "monthly" })));
  // Deleted, taken over by the one before, then restored: still one that repeats.
  ok(await p.do({ type: "deleteExpense", id: newest.id }));
  const prev = (await rents()).filter((x) => !x.deleted).sort((x, y) => y.date.localeCompare(x.date))[0];
  ok(await p.do(expense({ ...e, id: prev.id, date: prev.date, version: prev.version, repeat: "monthly" })));
  await p.state(); ok(await p.do({ type: "restoreExpense", id: newest.id })); assert.equal((await live()).length, 1);
  assert.equal((await p.do(expense({ ...e, id, version: first.version, description: "Rent paid" }))).status, 200);
});

test("upi or cash is kept, changed and cleared", async () => {
  const p = await new Browser().signIn(8), e = { amount: 1000, payers: { 8: 1000 }, split: { mode: "equal" as const, people: [8, 9] } }, one = async (id: string) => (await p.state()).expenses.find((x) => x.id === id)!;
  const id = ok(await p.do(expense({ ...e, via: "cash" }))); assert.equal((await one(id)).via, "cash");
  ok(await p.do(expense({ ...e, id, version: 1, via: "upi" }))); assert.equal((await one(id)).via, "upi");
  ok(await p.do(expense({ ...e, id, version: 2, via: null }))); assert.equal((await one(id)).via, null);
  assert.equal((await p.do(expense({ ...e, via: "card" as never }))).status, 400);
});

test("a group started from the first screen is completely separate", async () => {
  const x = new Browser(); x.ip = "7.7.7.7";
  const create = { group: "Goa gang", name: "Riya", people: ["Kabir", " Dev ", ""], pin: "4321" };
  assert.equal((await x.session({ create: { ...create, people: [] } })).status, 400); assert.equal((await x.session({ create: { ...create, people: ["riya"] } })).status, 400); assert.equal((await x.session({ create: { ...create, pin: "1" } })).status, 400);
  const made = await x.session({ create }); assert.equal(made.status, 200); const code = made.body.code as string; assert.match(code, /^[A-Z2-9]{8}$/);
  const s = await x.state(), [riya, kabir, dev] = s.people.map((p) => p.id);
  assert.deepEqual(s.people.map((p) => p.name), ["Riya", "Kabir", "Dev"]); assert.equal(s.groups.length, 1); assert.equal(s.groups[0].members.length, 3); assert.equal(s.space.code, code); assert.ok(s.space.canAdd && s.isAdmin && riya > 1000);
  const g = s.groups[0].id;
  // A friend joins with the code, however it's typed, and sees only these names.
  const k = new Browser(); k.ip = "7.7.7.8"; const list = (await k.session({ code: `${code.slice(0, 4).toLowerCase()} ${code.slice(4)}` })).body;
  assert.equal(list.space, "Goa gang"); assert.deepEqual(list.people.map((p: { name: string }) => p.name), ["Riya", "Kabir", "Dev"]);
  assert.equal((await k.session({ person: 2, pin: "1234" })).status, 400); // nobody from the fixed team can be picked with this code
  assert.deepEqual((await k.session({ person: kabir, pin: "1111" })).body, { step: "in" });
  const id = ok(await x.do(expense({ groupId: g, amount: 300, payers: { [riya]: 300 }, split: { mode: "equal", people: [riya, kabir, dev] } }))); assert.equal((await k.state()).expenses.length, 1);
  // The fixed team sees none of it, can't name them, and the other way round.
  const t = await new Browser().signIn(19), ts = await t.state();
  assert.equal(ts.people.length, 24); assert.ok(!ts.groups.some((y) => y.id === g) && !ts.expenses.some((y) => y.id === id)); assert.equal(ts.space.code, null); assert.equal(ts.space.canAdd, false);
  for (const [who, other] of [[t, riya], [x, 19]] as const) {
    const me = who === t ? 19 : riya;
    assert.equal((await who.do(expense({ amount: 200, payers: { [me]: 200 }, split: { mode: "equal", people: [me, other] } }))).status, 400);
    assert.equal((await who.do({ type: "settle", date: today(), notes: "", payments: [{ from: me, to: other, amount: 1, currency: "INR", groupId: null }] })).status, 400);
    assert.equal((await who.do({ type: "saveGroup", group: { name: "Mix", color: "red", members: [me, other], simplify: true, currency: "INR" } })).status, 400);
  }
  for (const a2 of [{ type: "deleteExpense", id }, { type: "comment", expenseId: id, text: "hi" }, { type: "archiveGroup", id: g, archived: true }] as Action[]) assert.ok([403, 404].includes((await t.do(a2)).status));
  // Adding people: only whoever started it, never the fixed team.
  assert.equal((await k.do({ type: "addPerson", name: "Zoya" })).status, 403); assert.equal((await t.do({ type: "addPerson", name: "Zoya" })).status, 403); assert.equal((await x.do({ type: "addPerson", name: "kabir" })).status, 400);
  ok2(await x.do({ type: "addPerson", name: "Zoya" })); const after = await k.state(); assert.equal(after.people.length, 4); assert.equal(after.groups[0].members.length, 4);
  // PIN resets stay inside too.
  assert.equal((await x.do({ type: "resetPin", person: 19 })).status, 400); assert.equal((await k.do({ type: "resetPin", person: riya })).status, 403); ok2(await x.do({ type: "resetPin", person: kabir })); assert.equal((await k.take(await state.GET(k.req("/api/state")))).status, 401);
  process.env.ALLOW_NEW_GROUPS = "off"; assert.deepEqual((await new Browser().session()).body, { step: "code", create: false }); assert.equal((await x.session({ create })).status, 403); delete process.env.ALLOW_NEW_GROUPS;
});
const ok2 = (r: { status: number; body: unknown }) => assert.equal(r.status, 200, JSON.stringify(r.body));
