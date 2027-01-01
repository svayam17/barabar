import { AsyncLocalStorage } from "node:async_hooks";
import { randomInt } from "node:crypto";
import { pool } from "./db.ts";
import { PEOPLE } from "./people.ts";

/** A set of people who can share groups. Number 1 is the fixed team; the others were started from the first screen.
 *  Nobody in one can see or name anybody in another. */
export interface Space { id: number; name: string; code: string | null; owner: number | null; people: Map<number, string> }
export const HOME = 1;
export const MAX_PEOPLE = 50;
const home: Space = { id: HOME, name: "Team", code: null, owner: null, people: new Map(PEOPLE.map((p) => [p.id, p.name])) };
export const isHomePerson = (id: number) => home.people.has(id);

const now = new AsyncLocalStorage<Space>();
export const inSpace = <T>(s: Space, fn: () => Promise<T>) => now.run(s, fn);
export function space(): Space {
  const s = now.getStore();
  if (!s) throw new Error("used outside a request");
  return s;
}
const load = async (where: string, value: unknown): Promise<Space | null> => {
  const { rows } = await pool().query(`select s.id, s.name, s.code, s.owner,
    (select json_agg(json_build_array(p.id, p.name) order by p.id) from people p where p.space_id = s.id) as people from spaces s where ${where}`, [value]);
  return rows[0] ? { ...rows[0], people: new Map(rows[0].people ?? []) } : null;
};
export async function spaceOf(person: number): Promise<Space> {
  if (isHomePerson(person)) return home;
  const s = await load("s.id = (select space_id from people where id = $1)", person);
  if (!s || s.id === HOME) throw new Error("no such person");
  return s;
}
export const spaceById = async (id: number) => (id === HOME ? home : load("s.id = $1", id));

// No 0/O, 1/I/L or U, so it survives being read out loud.
const LETTERS = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
export const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join("");
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const spaceByCode = async (typed: string) => (cleanCode(typed).length === 8 ? load("s.code = $1", cleanCode(typed)) : null);
export const canCreate = () => (process.env.ALLOW_NEW_GROUPS ?? "").trim().toLowerCase() !== "off";
