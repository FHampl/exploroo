/** The kit must notice what is wrong, or a passing run would say nothing. */
import { expect, test } from "vitest";
import { type HubLine, isLike, replay } from "./replay.js";
import { SESSIONS } from "./sessions.js";
import { checkSurface } from "./surface.js";

const HELLO = {
  type: "hello",
  version: 1,
  surface: {
    kind: "desktop",
    name: "Test",
    abilities: { console: false, network: false, picture: true, outline: false, microphone: false },
  },
};
const PLACE = { origin: "app:x", address: "Main window", title: "X" };
const VIEW = { width: 100, height: 100, scale: 1 };
const START = { type: "session", action: "start", place: PLACE, view: VIEW };
const BEGIN = { type: "remark", id: "r", phase: "begin", mode: "text", at: 1, place: PLACE, view: VIEW };
const END = { type: "remark", id: "r", phase: "end", at: 2, text: "Hm" };

test("[CHO-3.b] a surface in the right order has no problems, and every wrong order is named", () => {
  expect(checkSurface([HELLO, START, BEGIN, END])).toEqual([]);
  expect(checkSurface([START])[0]).toContain("not hello");
  expect(checkSurface([HELLO, BEGIN, END])[0]).toContain("no session");
  expect(checkSurface([HELLO, START, END])[0]).toContain("not open");
  expect(checkSurface([HELLO, START, BEGIN])[0]).toContain("never ended");
  const sound = { type: "remark", id: "r", phase: "audio", sequence: 0, samples: "AAAA" };
  expect(checkSurface([HELLO, START, BEGIN, sound, END])[0]).toContain("typed remark");
  expect(checkSurface([HELLO, { type: "shout" }])).toHaveLength(1);
});

test("[CHO-3.b] a hub that stays silent fails every recorded session, with the beat it failed at", async () => {
  const deaf: HubLine = { heard: [], send: () => undefined };
  for (const session of SESSIONS) expect(await replay(session, deaf, 0)).toMatch(/^Beat \d+/);
});

test("[CHO-3.b] a part of a message matches by the fields it names", () => {
  const message = { type: "reply", text: "No session is on", marks: [{ number: 1 }] };
  expect(isLike(message, { text: /^No/, marks: [{ number: 1 }] })).toBe(true);
  expect(isLike(message, { marks: [{ number: 2 }] })).toBe(false);
  expect(isLike(message, { missing: null })).toBe(false);
});
