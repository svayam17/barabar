import { money } from "./format.ts";
import type { Activity, PersonId, State } from "./types.ts";

/** What happened, in words: "Dev paid you ₹500". */
export function story(a: Activity, { me, expenses }: Pick<State, "me" | "expenses">, firstName: (id: PersonId) => string): string {
  const who = a.by === me ? "You" : firstName(a.by);
  const e = a.expenseId ? expenses.find((x) => x.id === a.expenseId) : undefined;
  switch (a.type) {
    case "expense_added": return `${who} added ${a.text}`;
    case "expense_edited": return `${who} edited ${a.text}`;
    case "expense_deleted": return `${who} deleted ${a.text}`;
    case "expense_restored": return `${who} restored ${a.text}`;
    case "expense_repeated": return `${a.text} repeated`;
    case "commented": return `${who} commented${e ? ` on ${e.kind === "settlement" ? "a payment" : e.description}` : ""}: ${a.text}`;
    case "group_created": return `${who} created ${a.text}`;
    case "group_edited": return `${who} edited ${a.text}`;
    case "group_archived": return `${who} archived ${a.text}`;
    case "group_restored": return `${who} brought back ${a.text}`;
    case "settled": {
      if (!e) return `${who} recorded a payment`;
      const from = +Object.keys(e.payers)[0], to = +Object.keys(e.shares)[0];
      return `${from === me ? "You" : firstName(from)} paid ${to === me ? "you" : firstName(to)} ${money(e.amount, e.currency)}`;
    }
  }
}
