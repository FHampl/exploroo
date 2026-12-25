/** Small, valid messages for the panel's unit tests. */
import {
  type AskMessage,
  Draft,
  type FromHub,
  type Mark,
  type ReplyMessage,
  State,
  type StateName,
} from "@exploroo/protocol";
import { createFakePanel, type FakeAnswers } from "../link.fake.js";
import { createStore } from "../store.js";

const place = { origin: "http://localhost:3000", address: "http://localhost:3000/a", title: "Orders" };
const choice = { id: "file", label: "File", options: [], health: { ready: true, says: "Fine." } };

export function aState(state: StateName): FromHub {
  return State.parse({
    type: "state",
    version: 1,
    state,
    steps: 0,
    drafting: 0,
    waiting: 0,
    overview: {
      origin: place.origin,
      sites: [place.origin],
      ai: choice,
      destination: { ...choice, approval: "enforced" },
      voice: { language: "en", health: choice.health },
      words: { bug: "bug", improvement: "improvement", question: "question" },
      priority: { bug: "normal", improvement: "normal", question: "low" },
      labels: { bug: [], improvement: [], question: [] },
      disk: { usedBytes: 0, capBytes: 200_000_000 },
      settingsFile: "settings.json",
    },
  });
}

export function aDraft(id: string, changes: Partial<Draft> = {}): Extract<FromHub, { type: "draft" }> {
  const draft = Draft.parse({
    id,
    remarkIds: [`r-${id}`],
    text: { kind: "bug", title: `Title ${id}`, happened: "It broke." },
    fingerprint: `print-${id}`,
    words: [{ text: "This broke", spoken: false, marks: [] }],
    place,
    path: [],
    trouble: [],
    pictures: [],
    destination: { id: "file", label: "File" },
    status: "waiting",
    ...changes,
  });
  return { type: "draft", draft };
}

export function aReply(id: string, text: string, changes: Partial<ReplyMessage> = {}): ReplyMessage {
  return { type: "reply", id, from: "exploroo", text, final: true, aloud: false, problem: false, ...changes };
}

export const aQuestion = (id: string, open = true): AskMessage => ({
  type: "ask",
  kind: "question",
  id,
  title: "Which one?",
  why: "",
  open,
  remarkId: "r1",
});

export const aMark = (number: number): Mark => ({
  number,
  at: 10,
  how: "picked",
  target: {
    kind: "element",
    role: "text",
    name: `Thing ${number}`,
    box: { x: 0, y: 0, width: 1, height: 1 },
    state: [],
  },
});

/** A store on a connected fake, in a session on a page. */
export function aSession(answers?: FakeAnswers) {
  const panel = createFakePanel(answers);
  const store = createStore(panel.link, panel.host);
  panel.status("connected");
  panel.page({ place, view: { width: 800, height: 600, scale: 1 } });
  panel.say(aState("on"));
  return { panel, store };
}
