/** The line to the hub with a stand-in for the browser's port. */
import { type FromSurface, State } from "@exploroo/protocol";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { LinkStatus } from "../panel/link.js";
import { HubLine, type HubPort } from "./hub-line.js";

const health = { ready: true, says: "Ready." };
const choice = { id: "file", label: "A file", options: [], health };
const STATE = State.parse({
  type: "state",
  version: 1,
  state: "on",
  steps: 0,
  drafting: 0,
  waiting: 0,
  overview: {
    sites: [],
    ai: choice,
    destination: { ...choice, approval: "enforced" },
    voice: { language: "en", health },
    words: { bug: "bug", improvement: "improvement", question: "question" },
    priority: { bug: "normal", improvement: "normal", question: "low" },
    labels: { bug: [], improvement: [], question: [] },
    disk: { usedBytes: 0, capBytes: 1 },
    settingsFile: "settings.json",
  },
});

function rig() {
  const ports: { sent: FromSurface[]; say(raw: unknown): void; end(): void }[] = [];
  const statuses: LinkStatus[] = [];
  const heard: string[] = [];
  let problem = "";
  const open = (): HubPort => {
    const sent: FromSurface[] = [];
    let hear = (_raw: unknown) => {};
    let end = () => {};
    ports.push({ sent, say: (raw) => hear(raw), end: () => end() });
    return {
      postMessage: (message: FromSurface) => void sent.push(message),
      disconnect: () => {},
      onMessage: {
        addListener: (listener: typeof hear) => {
          hear = listener;
        },
      },
      onDisconnect: {
        addListener: (listener: typeof end) => {
          end = listener;
        },
      },
    } as unknown as HubPort;
  };
  const line = new HubLine({
    open,
    problem: () => problem,
    hello: () => ({ type: "session", action: "stop" }),
    hear: ({ type }) => void heard.push(type),
    status: (status) => void statuses.push(status),
    welcomed: () => {},
  });
  const fail = (why: string) => {
    problem = why;
    ports.at(-1)?.end();
  };
  return { line, ports, statuses, heard, fail };
}

const cancel = { type: "remark", id: "r1", phase: "cancel" } as const;
const place = { origin: "http://a.test", address: "http://a.test/", title: "A" };
const begin = {
  type: "remark",
  id: "r1",
  phase: "begin",
  mode: "text",
  at: 1,
  place,
  view: { width: 1, height: 1, scale: 1 },
} as const;
const end = { type: "remark", id: "r1", phase: "end", at: 2, text: "Hm" } as const;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("[SPD-5.a] a hub that is not installed is told apart from one that was lost", () => {
  const { line, ports, statuses, fail } = rig();
  line.want(true);
  fail("Specified native messaging host not found.");
  expect(statuses).toEqual(["hub-missing"]);
  vi.advanceTimersByTime(250);
  ports.at(-1)?.say(STATE);
  fail("Native host has exited.");
  expect(statuses).toEqual(["hub-missing", "connected", "lost"]);
});

test("[SPD-3.c] a remark the hub has not confirmed is sent whole again, a decision never", () => {
  const { line, ports, fail } = rig();
  line.want(true);
  ports[0]?.say(STATE);
  line.send(begin);
  fail("Native host has exited.");
  line.send(end);
  line.send({ type: "decision", action: "retry", remarkId: "r1" });
  vi.advanceTimersByTime(250);
  ports[1]?.say(STATE);
  expect(ports[1]?.sent.slice(1)).toEqual([begin, end]);
  ports[1]?.say({
    type: "reply",
    from: "you",
    id: "said-r1",
    remarkId: "r1",
    text: "Hm",
    final: true,
    aloud: false,
    problem: false,
  });
  fail("Native host has exited.");
  vi.advanceTimersByTime(250);
  ports[2]?.say(STATE);
  expect(ports[2]?.sent.slice(1)).toEqual([]);
});

test("[SPD-3.c] a remark that was thrown away does not come back", () => {
  const { line, ports, fail } = rig();
  line.want(true);
  ports[0]?.say(STATE);
  line.send(begin);
  line.send(cancel);
  fail("Native host has exited.");
  vi.advanceTimersByTime(250);
  ports[1]?.say(STATE);
  expect(ports[1]?.sent).toHaveLength(1);
});

const settles = { type: "reply", from: "you", text: "", final: true, aloud: false, problem: false };

test("[SPD-3.c] a refused or empty remark is settled too, and an answer settles only itself", () => {
  const { line, ports, fail } = rig();
  line.want(true);
  ports[0]?.say(STATE);
  for (const id of ["refused", "asked", "answer"]) line.send({ ...begin, id });
  ports[0]?.say({ ...settles, id: "said-refused", gone: true });
  for (const id of ["refused", "asked", "answer"]) line.send({ ...end, id });
  ports[0]?.say({ ...settles, id: "said-answer", remarkId: "asked" });
  ports[0]?.say({ ...settles, id: "said-asked", final: false });
  fail("Native host has exited.");
  vi.advanceTimersByTime(250);
  ports[1]?.say(STATE);
  expect(ports[1]?.sent.slice(1)).toEqual([
    { ...begin, id: "asked" },
    { ...end, id: "asked" },
  ]);
});

test("[SPD-3.c] thirty remarks made without a hub all arrive", () => {
  const { line, ports } = rig();
  line.want(true);
  const ids = Array.from({ length: 30 }, (_, index) => `r${index}`);
  for (const id of ids) {
    line.send({ ...begin, id });
    line.send({ ...end, id });
  }
  ports[0]?.say(STATE);
  expect(ports[0]?.sent).toHaveLength(61);
});

test("[SPD-3.d] nobody needs the hub, so it is left after a moment", () => {
  const { line, ports, statuses } = rig();
  line.want(true);
  ports[0]?.say(STATE);
  line.want(false);
  line.want(true);
  vi.advanceTimersByTime(2000);
  expect(statuses).toEqual(["connected"]);
  line.want(false);
  vi.advanceTimersByTime(1000);
  expect(statuses).toEqual(["connected", "connecting"]);
});

test("[SEC-7.a] what is not a message of the hub is not passed on", () => {
  const { line, ports, heard } = rig();
  line.want(true);
  ports[0]?.say({ type: "state", state: "on" });
  ports[0]?.say({ type: "run", code: "alert(1)" });
  expect(heard).toEqual([]);
});
