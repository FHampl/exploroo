/** Realistic material for the gallery: one order desk under test, its drafts and what Exploroo said. */
import type { Draft, FromHub, Mark, Overview, ReplyMessage, StateName } from "@exploroo/protocol";

export const PLACE = {
  origin: "http://localhost:3000",
  address: "http://localhost:3000/orders/new",
  title: "New order",
};
export const PAGE = { place: PLACE, view: { width: 1040, height: 900, scale: 2 } };
/** Another site in the same browser, which is not part of the session. */
export const MAIL = {
  ...PAGE,
  place: { origin: "https://mail.example.com", address: "https://mail.example.com/inbox", title: "Inbox" },
};
const TRACKER = { id: "team", label: "Team tracker" };
const FINE = { ready: true, says: "Working." };

export function overview(changes: Partial<Overview> = {}): Overview {
  return {
    origin: PLACE.origin,
    sites: [PLACE.origin, "https://staging.orders.example"],
    readValues: [],
    mask: [],
    ai: {
      id: "claude-code",
      label: "Claude Code, the agent on this computer",
      options: [
        { id: "claude-code", label: "Claude Code, the agent on this computer" },
        { id: "codex", label: "Codex" },
        { id: "claude", label: "Claude, over its API" },
      ],
      health: { ready: true, says: "Signed in, answers in about 3 s." },
    },
    destination: {
      ...TRACKER,
      options: [
        TRACKER,
        { id: "markdown", label: "Markdown file" },
        { id: "report", label: "Session report" },
        { id: "changelog", label: "Changelog writer" },
      ],
      health: { ready: true, says: "The connector answers." },
      approval: "enforced",
    },
    voice: {
      language: "en",
      health: { ready: true, says: "The English pack is installed." },
      natural: {
        voices: [
          { id: "heart", label: "Heart, a woman's voice" },
          { id: "michael", label: "Michael, a man's voice" },
        ],
        chosen: "heart",
      },
    },
    words: { bug: "bug", improvement: "improvement", question: "question" },
    priority: { bug: "high", improvement: "normal", question: "low" },
    labels: { bug: ["orders", "found-by-hand"], improvement: [], question: [] },
    disk: { usedBytes: 400_000, capBytes: 200_000_000 },
    settingsFile: "~/.config/exploroo/settings.json",
    ...changes,
  };
}

export function state(
  name: StateName,
  counts: { steps?: number; drafting?: number; waiting?: number } = {},
  uses = overview(),
): FromHub {
  return {
    type: "state",
    version: 1,
    state: name,
    steps: 0,
    drafting: 0,
    waiting: 0,
    ...counts,
    overview: uses,
  };
}

export function reply(
  id: string,
  from: ReplyMessage["from"],
  text: string,
  more: Partial<ReplyMessage> = {},
): ReplyMessage {
  return { type: "reply", id, from, text, final: true, aloud: false, problem: false, ...more };
}

export function mark(number: number, name: string, role: string, label?: string): Mark {
  return {
    number,
    at: number * 900,
    how: "picked",
    target: {
      kind: "element",
      name,
      role,
      box: { x: 600, y: 400, width: 80, height: 20 },
      state: [],
      ...(label && { around: { label } }),
    },
  };
}

export const TOTAL = mark(1, "1,284.00", "text", "Order total");
export const QUOTE = mark(2, "1,254.00", "text", "Quote Q-1042");

/** A small picture of a page with a red circle, drawn here so the gallery carries no files. */
export function thumbnail(x: number, y: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = 162;
  canvas.height = 108;
  const pen = canvas.getContext("2d");
  if (!pen) return "";
  pen.fillStyle = "white";
  pen.fillRect(0, 0, 162, 108);
  pen.fillStyle = "lightgray";
  for (let line = 14; line < 100; line += 14) pen.fillRect(12, line, line % 28 ? 90 : 130, 5);
  pen.strokeStyle = "firebrick";
  pen.lineWidth = 4;
  pen.ellipse(x, y, 32, 17, -0.1, 0, 7);
  pen.stroke();
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function draft(
  id: string,
  title: string,
  changes: Partial<Draft> = {},
  text: Partial<Draft["text"]> = {},
): Draft {
  return {
    id,
    remarkIds: [`r-${id}`],
    text: {
      kind: "bug",
      title,
      happened: `${title}.`,
      expected: "",
      steps: [],
      priority: "normal",
      labels: [],
      ...text,
    },
    fingerprint: `print-${id}-1`,
    words: [{ text: `${title}, right here [1].`, spoken: true, marks: [TOTAL] }],
    place: PLACE,
    path: [],
    trouble: [],
    pictures: [],
    destination: TRACKER,
    staysBehind: [],
    status: "waiting",
    ...changes,
  };
}

const CALL = `create_issue\n${JSON.stringify(
  {
    projectKey: "ORD",
    title: "Order total is 30.00 higher than the quote",
    type: "bug",
    priority: "p1",
    description:
      "With quote Q-1042 applied, the summary shows 1,284.00. The extra 30.00 equals the delivery line.\n\n### Expected\n\nThe quote total, 1,254.00.\n\n### Steps\n\n1. Orders\n2. New order\n3. Chose quote Q-1042",
    extra: { field_20417: { id: "302" } },
  },
  null,
  2,
)}`;

export const totalDraft = (changes: Partial<Draft> = {}): Draft =>
  draft(
    "total",
    "Order total is 30.00 higher than the quote",
    {
      words: [{ text: "This total [1] does not match the quote [2].", spoken: true, marks: [TOTAL, QUOTE] }],
      pictures: [
        { id: "p1", format: "image/jpeg", width: 1000, height: 667, thumbnail: thumbnail(98, 48) },
        { id: "p2", format: "image/jpeg", width: 1000, height: 667, thumbnail: thumbnail(104, 66) },
      ],
      trouble: [
        {
          at: 1,
          kind: "request",
          method: "GET",
          address: "http://localhost:3000/api/quotes/Q-1042",
          status: 500,
          message: "Internal Server Error",
        },
      ],
      preview: CALL,
      ...changes,
    },
    {
      happened:
        "With quote Q-1042 applied, the summary shows 1,284.00. The extra 30.00 equals the delivery line.",
      expected: "The quote total, 1,254.00.",
      steps: ["Orders", "New order", "chose quote Q-1042", "set a delivery window."],
    },
  );

export const labelDraft = (changes: Partial<Draft> = {}) =>
  draft("label", "Delivery instructions label is cut off", changes, { kind: "improvement" });
export const saveDraft = (changes: Partial<Draft> = {}) =>
  draft("save", "Should Save stay enabled while the quote loads?", changes, { kind: "question" });

export const says = (...drafts: Draft[]): FromHub[] => drafts.map((one) => ({ type: "draft", draft: one }));

export const totalTalk = [
  reply("w1", "you", "This total [1] does not match the quote [2].", { remarkId: "r-total" }),
  reply(
    "a1",
    "exploroo",
    "They differ by 30.00, which is exactly the delivery line. I drafted it as a bug.",
    { remarkId: "r-total" },
  ),
];

export const unhealthy = { ...FINE, ready: false };
