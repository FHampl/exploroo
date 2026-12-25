/** What pages and panels are told. */
import { expect, test } from "vitest";
import type { Kept, KeptCapture } from "./memory.js";
import { captureOf, pageStateOf } from "./show.js";

const place = { origin: "http://a.test", address: "http://a.test/", title: "A" };
const view = { width: 1, height: 1, scale: 1 };
const talking = (phase: NonNullable<KeptCapture["phase"]>): Kept => ({
  session: { origin: place.origin, tabs: [], currentTab: 1, last: { place, view }, isConfirmed: true },
  capture: { mode: "voice", key: "r", startedAt: 1, marks: [], spots: [], hearing: false, phase },
  settled: undefined,
  pointing: false,
  sites: [place.origin],
  settingsSites: [],
  readValues: [],
  mask: [],
});
const signIn = (kept: Kept) => {
  const state = pageStateOf(kept, { state: "listening", waiting: 0 });
  return state.on ? state.sign.state : "off";
};

test("[SPD-4.a] page and panel say listening only while the microphone is open, whatever the hub still says", () => {
  expect([signIn(talking("opening")), captureOf(talking("opening"))]).toEqual(["on", undefined]);
  expect([signIn(talking("open")), captureOf(talking("open"))?.mode]).toEqual(["listening", "voice"]);
  expect([signIn(talking("ending")), captureOf(talking("ending"))]).toEqual(["on", undefined]);
});
