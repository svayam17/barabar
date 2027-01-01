import pg from "pg";
import { randomBytes } from "node:crypto";
import { PEOPLE } from "./people.ts";
import { TRIP_GROUP } from "./types.ts";

const SCHEMA_VERSION = `5-${PEOPLE.length}`;
export type Db = pg.PoolClient;

export const databaseUrl = () => process.env.DATABASE_URL || process.env.POSTGRES_URL || "";

const g = globalThis as unknown as { __pool?: pg.Pool; __ready?: Promise<string> };

export function pool(): pg.Pool {
  if (!g.__pool) {
    const url = new URL(databaseUrl());
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    // TLS is set below, so the URL's own flags would only override it.
    url.searchParams.delete("sslmode");
    url.searchParams.delete("channel_binding");
    g.__pool = new pg.Pool({
      connectionString: url.toString(), ssl: local ? false : true, max: local ? 1 : 4,
      idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000,
    });
    g.__pool.on("error", (e) => console.error("idle database connection dropped:", e.message));
  }
  return g.__pool;
}

/** Runs `fn` in a transaction. Use only the client passed in: the pool may have a single connection. */
export async function tx<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const db = await pool().connect();
  let broken = false;
  try {
    await db.query("begin");
    const out = await fn(db);
    await db.query("commit");
    return out;
  } catch (e) {
    await db.query("rollback").catch(() => { broken = true; });
    throw e;
  } finally {
    db.release(broken);
  }
}

const SCHEMA = `
create table if not exists app_settings (key text primary key, value text not null);
create table if not exists people (id int primary key, upi text, pin_hash text, pin_version int not null default 0);
create table if not exists spaces (id serial primary key, name text not null, code text unique, owner int, group_id uuid, created_at timestamptz not null default now());
alter table people add column if not exists space_id int not null default 1;
alter table people add column if not exists name text;
create index if not exists people_space on people (space_id);
create sequence if not exists new_people start 1001;
create table if not exists attempts (key text primary key, count int not null, reset_at timestamptz not null);
create table if not exists groups (
  id uuid primary key default gen_random_uuid(), name text not null, color text not null, members int[] not null,
  simplify boolean not null, currency text not null, archived boolean not null default false,
  created_by int not null references people(id), created_at timestamptz not null default now());
create table if not exists expenses (
  id uuid primary key default gen_random_uuid(), version int not null default 1, kind text not null,
  group_id uuid references groups(id), description text not null, category text not null, currency text not null,
  amount bigint not null check (amount > 0), date text not null, payers jsonb not null, shares jsonb not null, split jsonb,
  participants int[] not null, notes text not null default '', repeat text not null default 'none',
  repeat_day int, next_date text, has_receipt boolean not null default false,
  created_by int not null references people(id), created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(), deleted boolean not null default false);
alter table expenses add column if not exists series uuid;
alter table expenses add column if not exists paid_via text;
create index if not exists expenses_group on expenses (group_id);
create index if not exists expenses_people on expenses using gin (participants);
create index if not exists expenses_due on expenses (next_date) where next_date is not null;
create table if not exists receipts (expense_id uuid primary key references expenses(id), data bytea not null);
create table if not exists comments (
  id uuid primary key default gen_random_uuid(), expense_id uuid not null references expenses(id),
  by_id int not null references people(id), body text not null, at timestamptz not null default now());
create index if not exists comments_expense on comments (expense_id);
create table if not exists activity (
  id uuid primary key default gen_random_uuid(), at timestamptz not null default clock_timestamp(),
  by_id int not null references people(id), type text not null, group_id uuid, expense_id uuid, body text not null);
create index if not exists activity_at on activity (at desc);
`;

async function prepare(): Promise<string> {
  try {
    const { rows } = await pool().query("select key, value from app_settings where key in ('schema', 'secret')");
    const found = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    if (found.schema === SCHEMA_VERSION && found.secret) return found.secret;
  } catch (e) {
    if ((e as { code?: string }).code !== "42P01") throw e; // 42P01: the tables aren't there yet
  }
  return tx(async (db) => {
    await db.query("select pg_advisory_xact_lock(724301)");
    await db.query(SCHEMA);
    await db.query("insert into spaces (id, name) values (1, 'Team') on conflict do nothing");
    await db.query("select setval('spaces_id_seq', greatest((select max(id) from spaces), 1))");
    await db.query("insert into people (id) select unnest($1::int[]) on conflict do nothing", [PEOPLE.map((p) => p.id)]);
    await db.query(`insert into groups (id, name, color, members, simplify, currency, created_by)
      values ($1, 'Manali trip', 'blue', $2, true, 'INR', 2) on conflict (id) do nothing`, [TRIP_GROUP, PEOPLE.map((p) => p.id)]);
    await db.query("insert into app_settings values ('secret', $1) on conflict do nothing", [randomBytes(32).toString("hex")]);
    // Copies made before there was a series: tie each set together by what repeating never changes.
    await db.query(`update expenses e set series = s.first from (
        select group_id, description, created_by, amount, currency, (array_agg(id order by date, created_at))[1] as first from expenses
        where kind = 'expense' and id in (select expense_id from activity where type = 'expense_repeated') group by 1, 2, 3, 4, 5) s
      where e.series is null and e.kind = 'expense' and e.group_id is not distinct from s.group_id and e.description = s.description
        and e.created_by = s.created_by and e.amount = s.amount and e.currency = s.currency`);
    await db.query("insert into app_settings values ('schema', $1) on conflict (key) do update set value = excluded.value", [SCHEMA_VERSION]);
    return (await db.query("select value from app_settings where key = 'secret'")).rows[0].value as string;
  });
}

/** Makes sure the tables exist and returns the session signing secret. */
export function ready(): Promise<string> {
  g.__ready ??= prepare().catch((e) => { g.__ready = undefined; throw e; });
  return g.__ready;
}
