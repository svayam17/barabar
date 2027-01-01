// Shared contract between server and client. Money is always integer minor units (paise, cents).
export type PersonId = number;
export type Amounts = Record<number, number>;
/** The group everyone starts in. Made once by the database setup; it can be renamed or edited like any other. */
export const TRIP_GROUP = "24000000-0000-4000-8000-000000000001";
/** How the payer paid, so they remember. Null when they didn't say. */
export type Via = "upi" | "cash";
export type Repeat = "none" | "weekly" | "monthly" | "yearly";
export type Currency = "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD" | "THB";
export type Category =
  | "food" | "drinks" | "groceries" | "travel" | "fuel" | "stay" | "rent" | "bills"
  | "fun" | "shopping" | "health" | "gifts" | "work" | "other";

export type Split =
  | { mode: "equal"; people: PersonId[] }
  | { mode: "exact"; values: Amounts }                       // minor units, must total amount
  | { mode: "percent"; values: Amounts }                     // basis points, must total 10000
  | { mode: "shares"; values: Amounts }                      // weights, e.g. 1, 2, 0.5
  | { mode: "adjust"; people: PersonId[]; values: Amounts }  // equal split plus per-person extras in minor units
  | { mode: "items"; items: SplitItem[] };                   // the rest (tax, tip) is spread in proportion
export interface SplitItem { name: string; amount: number; people: PersonId[] }

export interface Person { id: PersonId; name: string; upi: string | null; joined: boolean }
export interface Group {
  id: string; name: string; color: "blue" | "red" | "yellow" | "black";
  members: PersonId[]; simplify: boolean; currency: Currency; archived: boolean; createdBy: PersonId; createdAt: string;
}
export interface Comment { id: string; by: PersonId; text: string; at: string }
export interface Expense {
  id: string; version: number; kind: "expense" | "settlement"; groupId: string | null;
  description: string; category: Category; currency: Currency; amount: number;
  date: string; // YYYY-MM-DD
  payers: Amounts; shares: Amounts; // settlement: payers={from:amount}, shares={to:amount}
  split: Split | null; notes: string; repeat: Repeat; via: Via | null; series: string | null; /* shared by every copy of a repeating expense */ hasReceipt: boolean;
  comments: Comment[]; createdBy: PersonId; createdAt: string; updatedAt: string; deleted: boolean;
}
export interface Activity {
  id: string; at: string; by: PersonId; type:
    | "expense_added" | "expense_edited" | "expense_deleted" | "expense_restored" | "expense_repeated"
    | "settled" | "commented" | "group_created" | "group_edited" | "group_archived" | "group_restored";
  groupId: string | null; expenseId: string | null; text: string; // text = expense description, group name, or comment
}
export interface State {
  print: string; // changes whenever anything below does
  me: PersonId; isAdmin: boolean; people: Person[]; groups: Group[]; expenses: Expense[]; // includes deleted ones, flagged
  activity: Activity[]; today: string;
  space: { name: string; code: string | null; canAdd: boolean }; // code is null for the fixed team
}

export interface ExpenseInput {
  id?: string; version?: number; groupId: string | null; description: string; category: Category;
  currency: Currency; amount: number; date: string; payers: Amounts; split: Split; notes: string; repeat: Repeat; via?: Via | null;
  key?: string; // uuid for a new expense; sending the same one again never adds it twice
  receipt?: string | null; // JPEG data URL; null removes; undefined leaves as is
}
// POST /api/do  body = Action  ->  200 { ok: true, id?: string } | 4xx { error: string }
export type Action =
  | { type: "saveExpense"; expense: ExpenseInput }
  | { type: "deleteExpense"; id: string }
  | { type: "restoreExpense"; id: string }
  | { type: "settle"; payments: { from: PersonId; to: PersonId; amount: number; currency: Currency; groupId: string | null }[]; date: string; notes: string; key?: string; sure?: boolean }
  | { type: "comment"; expenseId: string; text: string }
  | { type: "saveGroup"; group: { id?: string; name: string; color: Group["color"]; members: PersonId[]; simplify: boolean; currency: Currency; seen?: PersonId[] } } // seen: the members when the form was opened
  | { type: "archiveGroup"; id: string; archived: boolean }
  | { type: "setUpi"; upi: string }
  | { type: "changePin"; current: string; next: string }
  | { type: "addPerson"; name: string } // only in a space somebody started themselves, by that person
  | { type: "resetPin"; person: PersonId }; // admin only

// GET  /api/session -> { step: "setup", missing: string[] } | { step: "code" } | { step: "person", people: {id,name,joined}[] } | { step: "in" }
// POST /api/session { code } -> next session step (sets a short-lived "code ok" cookie)
// POST /api/session { person, pin } -> { step: "in" } (first time for that person, the pin is created)
// DELETE /api/session -> signs out
// GET  /api/state -> State (401 when signed out)
// GET  /api/receipt/[expenseId] -> image/jpeg
export type Session =
  | { step: "setup"; missing: string[] } | { step: "code"; create: boolean }
  | { step: "person"; space: string; people: { id: PersonId; name: string; joined: boolean }[] } | { step: "in"; code?: string };
export interface NewSpace { group: string; name: string; people: string[]; pin: string }
