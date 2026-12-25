/** What a person does in a session of a test: the settings they have, how they start, and what they type. */
import { fileURLToPath } from "node:url";
import { type FakeBrowser, SAMPLE } from "./hub-box.js";

const AGENT = fileURLToPath(new URL("./scripted-agent.mjs", import.meta.url));
export const SETTINGS = {
  ai: "scripted",
  ais: { scripted: { via: "agent", label: "Scripted", command: process.execPath, args: [AGENT] } },
  sites: [{ origin: SAMPLE.place.origin }],
};
export const START = { type: "session", action: "start", place: SAMPLE.place, view: SAMPLE.view };

export function type(browser: FakeBrowser, id: string, text: string): void {
  const at = Date.now();
  const { place, view } = SAMPLE;
  browser.say({ type: "remark", id, phase: "begin", mode: "text", at, place, view });
  browser.say({ type: "remark", id, phase: "end", at: at + 5, text });
}
