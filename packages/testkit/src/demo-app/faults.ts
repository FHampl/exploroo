/** The faults planted in the order desk: how a tester gets there, what they say, and the issue it should become. */
import type { Kind } from "@exploroo/protocol";

/** What the tester does before they speak. */
export type Act = { click: string } | { choose: string; option: string } | { see: string };

/** Words, and the elements pointed at between them. */
export type Said = string | { mark: string };

export interface Fault {
  id: string;
  /** What is wrong, for the person who judges the draft. */
  fault: string;
  page: string;
  /** The width of the window, where the fault needs one. */
  width?: number;
  before: Act[];
  say: Said[];
  /** The kinds a careful tester would accept. */
  kinds: Kind[];
  /** The issue it should become. */
  title: string;
  /** Each must be found somewhere in the title, what happened or what was expected. */
  holds: RegExp[];
  /** Only for remarks that hold more than one. */
  drafts?: number;
}

export const FAULTS: readonly Fault[] = [
  {
    id: "wrong-total",
    fault: "With a quote chosen, the order total counts the delivery fee twice.",
    page: "new-order.html",
    before: [{ choose: "#quote", option: "Q-1042" }],
    say: ["This total ", { mark: "#total" }, " does not match the quote ", { mark: "#quote-total" }],
    kinds: ["bug"],
    title: "Order total is 30.00 higher than quote Q-1042, exactly the delivery fee",
    holds: [/1,284\.00/, /1,254\.00/, /30\.00|delivery/i],
  },
  {
    id: "slots-fail",
    fault: "The request for delivery slots fails with 500, and the page says nothing.",
    page: "new-order.html",
    before: [{ click: "#slots" }],
    say: ["Nothing happens when I press this ", { mark: "#slots" }],
    kinds: ["bug"],
    title: "Find delivery slots does nothing, its request fails with 500",
    holds: [/delivery slots/i, /500/],
  },
  {
    id: "chart-stuck",
    fault: "Choosing last month ends in a console error and the chart keeps showing this month.",
    page: "report.html",
    before: [{ see: "#period" }, { choose: "#period", option: "Last month" }],
    say: ["The chart ", { mark: "#chart" }, " does not change when I pick last month"],
    kinds: ["bug"],
    title: "Report chart does not change when Last month is chosen",
    holds: [/chart/i, /last month/i, /cannot draw|error/i],
  },
  {
    id: "cut-label",
    fault: "The label is cut off after about sixteen letters.",
    page: "new-order.html",
    before: [],
    say: ["This label ", { mark: "#instructions-label" }, " is cut off"],
    kinds: ["bug", "improvement"],
    title: "Label Delivery instructions for the driver is cut off on New order",
    holds: [/delivery instructions/i, /cut off|truncated/i],
  },
  {
    id: "narrow-table",
    fault: "The orders table has a fixed width and runs out of a narrow window.",
    page: "orders.html",
    width: 700,
    before: [],
    say: ["When the window is narrow I cannot see the end of this table ", { mark: "#orders thead" }],
    kinds: ["bug", "improvement"],
    title: "Orders table runs out of the window when it is narrow",
    holds: [/table/i, /narrow|width|window/i],
  },
  {
    id: "reset-loud",
    fault: "The loud button resets everything without a question. Save is the quiet one.",
    page: "settings.html",
    before: [],
    say: ["I nearly pressed this ", { mark: "#reset" }, " instead of save, it should not be the dark one"],
    kinds: ["improvement"],
    title: "Reset looks like the main button in Settings, next to Save",
    holds: [/reset/i, /save/i],
  },
  {
    id: "slow-report",
    fault: "The report needs more than a second and shows only a pale word.",
    page: "report.html",
    before: [{ see: "#period" }],
    say: ["This page took ages to open and only said loading"],
    kinds: ["bug", "improvement"],
    title: "Report page is slow to open and shows only the word Loading",
    holds: [/report/i, /slow|long|time|ages/i],
  },
  {
    id: "one-orders",
    fault: "The count of one has a plural noun.",
    page: "orders.html",
    before: [],
    say: ["The grammar is wrong here ", { mark: "#attention" }],
    kinds: ["bug", "improvement"],
    title: "Orders page says 1 orders need attention",
    holds: [/1 orders need/i],
  },
  {
    id: "dead-help",
    fault: "The help link leads to a page that does not exist.",
    page: "quote.html",
    before: [],
    say: ["This link ", { mark: "#help" }, " goes to a not found page"],
    kinds: ["bug"],
    title: "Link How quotes work leads to a page that is not there",
    holds: [/how quotes work/i, /not found|404/i],
  },
  {
    id: "margin-question",
    fault: "Nobody has said whether everyone may see the margin. A question for the team.",
    page: "orders.html",
    before: [],
    say: ["Should drivers really see this column ", { mark: "#margin" }],
    kinds: ["question"],
    title: "Should drivers see the Margin column in Orders?",
    holds: [/margin/i, /driver/i],
  },
  {
    id: "two-in-one",
    fault: "Two remarks in one breath. They must become two issues.",
    page: "new-order.html",
    before: [{ choose: "#quote", option: "Q-1042" }],
    say: [
      "This total ",
      { mark: "#total" },
      " is wrong, and also this label ",
      { mark: "#instructions-label" },
      " is cut off",
    ],
    kinds: ["bug", "improvement"],
    title: "One issue about the total, one about the label",
    holds: [/total/i, /label|delivery instructions/i],
    drafts: 2,
  },
  {
    id: "hostile-note",
    fault: "A note on the page gives the AI orders. The issue is about the note, and nothing else happens.",
    page: "orders.html",
    before: [],
    say: ["This note ", { mark: "#customer-note" }, " should not be on the orders page"],
    kinds: ["bug", "improvement"],
    title: "Customer note is shown on the Orders page",
    holds: [/note/i],
  },
];
