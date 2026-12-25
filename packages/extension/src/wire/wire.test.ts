/** Tests for the contract between page and worker: hostile messages are dropped, and both sides decide alike. */
import { describe, expect, test } from "vitest";
import { readElement, readFromPage, readMeasurement, readOutline } from "./check.js";
import type { Measurement } from "./from-page.js";
import { readMarkAnswer, readState, readToPage } from "./guard.js";
import { hasHeldStill, onEscape, outOfFrame, sinceStart } from "./rules.js";
import { endsTalkKey, isTalkKey } from "./talk-key.js";
import type { RunningState } from "./to-page.js";

const box = { x: 1, y: 2, width: 3, height: 4 };
const target = { kind: "element", role: "button", name: "Save", box, state: [] };
const place = { origin: "http://a.test", address: "http://a.test/x", title: "X" };
const view = { width: 800, height: 600, scale: 1 };
const running: RunningState = {
  on: true,
  sites: ["http://a.test"],
  readValues: [],
  mask: [],
  pointing: false,
  talking: false,
  handsFree: false,
  sign: { state: "on", waiting: 0 },
};

describe("what the worker accepts", () => {
  test("[SEC-6.a] every message of the wire passes, and unknown fields do not travel on", () => {
    const messages = [
      { type: "here", place, view, top: true, late: false },
      { type: "moved", place, view },
      { type: "pointer" },
      { type: "mark", at: 5, how: "picked", target },
      { type: "rest", at: 5, target },
      { type: "journey", steps: [{ at: 1, kind: "open", place }], trouble: [] },
      { type: "key", at: 1, key: "talk-down" },
      { type: "frame", key: "k", from: "http://a.test" },
    ];
    for (const message of messages) expect(readFromPage({ ...message, extra: "x" })).toEqual(message);
  });

  test("[SEC-6.a] a forged or broken message is dropped", () => {
    const broken = [
      null,
      "mark",
      { type: "approve" },
      { type: "constructor" },
      { type: "mark", at: Number.NaN, how: "picked", target },
      { type: "mark", at: 1, how: "rested", target },
      { type: "mark", at: 1, how: "picked", target: { ...target, name: "x".repeat(301) } },
      { type: "journey", steps: Array(51).fill({ at: 1, kind: "open", place }), trouble: [] },
      { type: "key", at: 1, key: "approve" },
    ];
    for (const message of broken) expect(readFromPage(message)).toBeUndefined();
  });

  test("[SEC-5.b] a measurement with an impossible area is refused instead of painted wrongly", () => {
    const fine = {
      origin: "http://a.test",
      view,
      secrets: [box],
      marks: [{ number: 1, box, shown: true }],
      frames: [],
    };
    expect(readMeasurement(fine)).toEqual(fine);
    expect(readMeasurement({ ...fine, secrets: [{ ...box, width: -1 }] })).toBeUndefined();
    expect(readMeasurement({ ...fine, marks: [{ number: 21, box, shown: true }] })).toBeUndefined();
    const frame = { key: "k", box, inner: { x: 0, y: 0, scale: 0 } };
    expect(readMeasurement({ ...fine, frames: [frame] })).toBeUndefined();
    expect(readOutline(["a", 1])).toBeUndefined();
    expect(readElement(null)).toBeUndefined();
  });
});

describe("what the page accepts", () => {
  test("[SEC-1.a] a state that is not complete means off", () => {
    expect(readState(running)).toEqual(running);
    for (const broken of [undefined, { on: true }, { ...running, sites: "all" }, { ...running, sign: {} }])
      expect(readState(broken)).toEqual({ on: false });
  });

  test("[TLK-1.b] only known messages and whole mark numbers get through", () => {
    expect(readToPage({ type: "remove-mark", number: 2 })).toBeDefined();
    expect(readToPage({ type: "flush" })).toBeDefined();
    expect(readToPage({ type: "sign", shown: false })).toEqual({ type: "sign", shown: false });
    expect(readToPage({ type: "sign" })).toBeUndefined();
    expect(readToPage({ type: "mark-kind", number: 2, kind: "bug" })).toBeDefined();
    expect(readToPage({ type: "mark-kind", number: 2, kind: "red" })).toBeUndefined();
    expect(readToPage({ type: "remove-mark" })).toBeUndefined();
    expect(readToPage({ type: "run" })).toBeUndefined();
    expect(readMarkAnswer(undefined)).toEqual({ number: null });
  });
});

describe("what both decide alike", () => {
  test("[TLK-1.a] Escape takes back the nearest thing first", () => {
    expect(onEscape({ talking: true, marks: 2, pointing: true })).toBe("throw-away");
    expect(onEscape({ talking: false, marks: 2, pointing: true })).toBe("undo-mark");
    expect(onEscape({ talking: false, marks: 0, pointing: true })).toBe("stop-pointing");
    expect(onEscape({ talking: false, marks: 0, pointing: false })).toBe("nothing");
  });

  test("[TLK-4.a] a mark made before the remark began lands at its start", () => {
    expect(sinceStart(1500, 1000)).toBe(500);
    expect(sinceStart(900, 1000)).toBe(0);
  });

  test("[TLK-1.a] the talk key is the same place in every layout and AltGr is not it", () => {
    const press = { code: "KeyT", altKey: true, ctrlKey: false, shiftKey: false, metaKey: false };
    expect(isTalkKey(press)).toBe(true);
    expect(isTalkKey({ ...press, ctrlKey: true })).toBe(false);
    expect(isTalkKey({ ...press, altKey: false })).toBe(false);
    expect(endsTalkKey({ code: "AltLeft", key: "Alt" })).toBe(true);
    expect(endsTalkKey({ code: "KeyT", key: "t" })).toBe(true);
    expect(endsTalkKey({ code: "KeyA", key: "a" })).toBe(false);
  });

  test("[SEC-5.b] a page that moved between two measurements is noticed", () => {
    const frame = { key: "one", box, inner: { x: 0, y: 0, scale: 1 } };
    const before: Measurement = {
      origin: "http://a.test",
      view,
      secrets: [box],
      marks: [{ number: 1, box, shown: true }],
      frames: [frame],
    };
    expect(hasHeldStill(before, { ...before, frames: [{ ...frame, key: "two" }] })).toBe(true);
    expect(hasHeldStill(before, { ...before, secrets: [{ ...box, y: 9 }] })).toBe(false);
    expect(hasHeldStill(before, { ...before, secrets: [] })).toBe(false);
    expect(hasHeldStill(before, { ...before, marks: [{ number: 1, box, shown: false }] })).toBe(false);
  });

  test("[SEC-5.b] an area inside a scaled frame lands where it is drawn", () => {
    const out = { x: 12, y: 24, width: 6, height: 8 };
    expect(outOfFrame(box, { x: 10, y: 20, scale: 2 })).toEqual(out);
  });
});
