/** Proves that the path stays complete, short and in order. */
import { Trouble } from "@exploroo/protocol";
import { expect, test } from "vitest";
import { JourneyLog } from "./journey-log.js";
import { step, trouble } from "./testing/samples.js";

test("[CTX-2.c] a long session keeps the newest 200 steps, not the first 200", () => {
  const log = new JourneyLog();
  for (let at = 0; at < 260; at++) log.add([step(at, "click", `b${at}`)], []);
  expect(log.count).toBe(200);
  expect(log.steps(0, 1)[0]?.at).toBe(60);
  expect(log.last(1)[0]?.at).toBe(259);
});

test("[CTX-2.b] a range past the end, zero and a negative start return what exists and nothing else", () => {
  const log = new JourneyLog();
  log.add(
    [1, 2, 3].map((at) => step(at, "click", `b${at}`)),
    [],
  );
  expect(log.last(0)).toEqual([]);
  expect(log.last(9).map((one) => one.at)).toEqual([1, 2, 3]);
  expect(log.steps(1, 1).map((one) => one.at)).toEqual([2]);
  expect(log.steps(3, 5)).toEqual([]);
  expect(log.steps(-2, 1).map((one) => one.at)).toEqual([1]);
});

test("[CTX-2.a] typing in one field is one step, but a second click on a button is a second step", () => {
  const log = new JourneyLog();
  log.add(
    [1, 2, 3].map((at) => step(at, "change", "Customer")),
    [],
  );
  log.add([step(4, "change", "Date"), step(5, "click", "Save"), step(6, "click", "Save")], []);
  expect(log.last(9).map((one) => one.at)).toEqual([3, 4, 5, 6]);
});

test("[CTX-3.b] an error loop does not push the one real error out, and says how often it came", () => {
  const log = new JourneyLog();
  log.add([], [trouble(1, "real")]);
  for (let at = 2; at < 500; at++) log.add([], [trouble(at, at % 2 ? "loop a" : "loop b")]);
  expect(log.recentTrouble(9).map((one) => one.message)).toEqual([
    "loop a (seen 249 times)",
    "loop b (seen 249 times)",
    "real",
  ]);
});

test("a counted message at full length still fits the draft's schema", () => {
  const log = new JourneyLog();
  log.add([], [trouble(1, "x".repeat(2000)), trouble(2, "x".repeat(2000))]);
  expect(Trouble.safeParse(log.recentTrouble(1)[0]).success).toBe(true);
});

test("[CTX-3.a] trouble is taken along once, also when it arrives after a remark it came before", () => {
  const log = new JourneyLog();
  const messages = (until: number) => log.takeTrouble(until).map((one) => one.message);
  log.add([], [trouble(1, "a"), trouble(5, "b"), trouble(6, "c")]);
  expect(messages(5)).toEqual(["a", "b"]);
  // It happened before the remark at 5 and comes only now.
  log.add([], [trouble(3, "late")]);
  expect(messages(9)).toEqual(["c", "late"]);
  expect(messages(9)).toEqual([]);
  // The same error again is new, and says how often it was seen.
  log.add([], [trouble(8, "a")]);
  expect(messages(9)).toEqual(["a (seen 2 times)"]);
  for (let at = 10; at < 80; at++) log.add([], [trouble(at, `e${at}`)]);
  expect(log.takeTrouble(100)).toHaveLength(50);
});
