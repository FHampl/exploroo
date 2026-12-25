/** One complete draft and the outer edges as fakes, for the tests of the decisions. */
import { type ConnectorSettings, Draft } from "@exploroo/protocol";
import type { Clock } from "../../ports.js";

/** Readable on purpose: two different texts never share a fingerprint. */
export const plainFingerprint = (text: string) => `fp:${text}`;

export function countingClock(): Clock {
  let count = 0;
  return { now: () => 1_700_000_000_000 + count, id: (prefix) => `${prefix}-${++count}` };
}

export function sampleDraft(changes: Partial<Draft> = {}, text: Partial<Draft["text"]> = {}): Draft {
  const place = { origin: "https://shop.test", address: "https://shop.test/orders/7", title: "Order 7" };
  const target = { kind: "element", role: "button", name: "Save", selector: "#save", state: [] } as const;
  const box = { x: 1, y: 2, width: 3, height: 4 };
  return Draft.parse({
    id: "d1",
    remarkIds: ["r1"],
    text: {
      kind: "improvement",
      title: "Total ignores the delivery fee",
      happened: "The total shows 120.00.",
      expected: "150.00",
      steps: ["Open order 7", "Press Save"],
      priority: "high",
      labels: ["checkout", "money"],
      ...text,
    },
    fingerprint: "",
    words: [
      {
        text: "this [1] is wrong",
        spoken: true,
        marks: [{ number: 1, target: { ...target, box }, at: 5, how: "picked" }],
      },
    ],
    place,
    path: [],
    trouble: [
      { at: 1, kind: "request", message: "Server error", method: "GET", address: "/api/total", status: 500 },
    ],
    pictures: [{ id: "p1", format: "image/png", width: 10, height: 10 }],
    destination: { id: "tracker", label: "Tracker" },
    status: "waiting",
    ...changes,
  });
}

export function sampleConnector(fields: ConnectorSettings["fields"] = {}): ConnectorSettings {
  const server = { command: "tracker-mcp", args: [] };
  const base = { kind: "connector", label: "Tracker", tool: "create_issue", approval: true } as const;
  return { ...base, heldBy: "exploroo", server, fields };
}
