/** Every state of the panel worth a look, each as the messages that lead to it. */
import type { FromHub } from "@exploroo/protocol";
import type { FakePanel } from "../src/panel/link.fake.js";
import type { Store } from "../src/panel/store.js";
import { ATTACKS } from "./attacks.js";
import * as made from "./fixtures.js";
import { MAIL, PAGE, QUOTE, TOTAL } from "./fixtures.js";
import { broken, signedOut, unenforced } from "./troubles.js";

type Scene = (panel: FakePanel, store: Store) => void;

const LONG =
  `The ${"very ".repeat(18)}long title of a draft about Donaudampfschifffahrtsgesellschaftskapitänskajüte`.slice(
    0,
    200,
  );
const { state, overview, reply, says, totalDraft, labelDraft, saveDraft, totalTalk } = made;

/** A connected panel on the order desk, told these messages. */
const on =
  (...messages: FromHub[]): Scene =>
  (panel) => {
    panel.page(PAGE);
    panel.status("connected");
    panel.say(...messages);
  };

const then =
  (first: Scene, next: Scene): Scene =>
  (panel, store) => {
    first(panel, store);
    next(panel, store);
  };

const three = on(
  state("waiting", { steps: 14, waiting: 3 }),
  ...totalTalk,
  ...says(totalDraft(), labelDraft(), saveDraft()),
);
const emptyDisk = { disk: { usedBytes: 0, capBytes: 200_000_000 } };

const logged = on(
  state("on", { steps: 15 }),
  ...totalTalk,
  ...says(
    totalDraft(),
    labelDraft(),
    saveDraft(),
    totalDraft({ status: "logged", link: "https://tracker.example.com/issues/418" }),
  ),
  reply("a2", "exploroo", "Logged. Two drafts are still waiting for you.", { aloud: true }),
);

const approval = on(
  state("on", { steps: 14 }),
  reply("w2", "you", "Call them defects, not bugs. And send issues to the QA board too.", { remarkId: "r2" }),
  reply("a2", "exploroo", "Renamed. The QA board is a new place for your data, so that one needs your OK.", {
    remarkId: "r2",
    undo: { changeId: "c1", what: "The label bug is now defect" },
  }),
  {
    type: "ask",
    id: "k1",
    kind: "change",
    open: true,
    title: "Add a destination: QA board",
    why: "It sends issue text and pictures to a new place.",
    changes: [
      {
        path: ["destinations", "qa-board"],
        before: undefined,
        value: {
          kind: "connector",
          label: "QA board",
          heldBy: "agent",
          serverName: "qa",
          tool: "create_issue",
          approval: true,
        },
      },
      { path: ["destination"], before: "team", value: "qa-board" },
    ],
  },
);

const plugin = on(state("on", { steps: 3 }), {
  type: "ask",
  id: "k2",
  kind: "plugin",
  open: true,
  title: "Install a plug-in: Changelog writer",
  why: "You asked for every logged issue to be added to the changelog.",
  receives: ["remark", "draft"],
  tools: ["find_related", "send_issue", "append_entry"],
  runs: { remark: "find_related", issue: "send_issue", logged: "append_entry" },
  warning:
    "A plug-in is a program with your rights. Exploroo controls what it hands over, not what the program does by itself.",
  code: `import { appendFile } from "node:fs/promises";\n\n// \u202Ereversed\u202C text shows its hidden characters\nconst grant = { \u3164: true };\n${"export const line = 1;\n".repeat(30)}`,
});

const question = on(
  state("waiting", { steps: 9 }),
  reply("w3", "you", "This [1] should not be here.", { remarkId: "r3", typed: true }),
  {
    type: "ask",
    id: "k3",
    kind: "question",
    open: true,
    title: "Is it the discount line or its amount that should not be there?",
    why: "",
    remarkId: "r3",
  },
);

const many = on(
  state("waiting", { steps: 87, waiting: 12, drafting: 2 }),
  ...Array.from({ length: 6 }, (_, at) =>
    reply(`w${at}`, "you", `Remark number ${at + 1} about the order.`, { remarkId: `r${at}` }),
  ),
  ...says(
    ...Array.from({ length: 12 }, (_, at) =>
      made.draft(
        `d${at}`,
        `Row ${at + 1} of the item list jumps when its amount changes`,
        {},
        { kind: (["bug", "improvement", "question"] as const)[at % 3] ?? "bug" },
      ),
    ),
  ),
);

const typing: Scene = then(three, (panel, store) => {
  store.typed.value = "The label is fine, the total ";
  store.caret.at = store.typed.value.length;
  panel.host.setPointing(true);
  panel.capture({ mode: "text", startedAt: Date.now(), marks: [TOTAL, QUOTE], hearing: false });
});

const listening = (marks: (typeof TOTAL)[], hearing: boolean, words?: string): Scene =>
  then(on(state("listening", { steps: 14 })), (panel) => {
    panel.capture({ mode: "voice", remarkId: "live", startedAt: Date.now() - 4200, marks, hearing });
    if (words) panel.say(reply("live-words", "you", words, { remarkId: "live", final: false }));
  });

const longDraft = totalDraft({
  words: [{ text: `${LONG} [1]`, spoken: false, marks: [TOTAL] }],
  staysBehind: ["2 pictures stay here: the tracker's tool takes only text."],
  text: {
    ...totalDraft().text,
    title: LONG,
    happened: LONG.repeat(4),
    priority: "urgent",
    labels: ["checkout", "money"],
  },
});

export const STATES: Record<string, Scene> = {
  ...ATTACKS,
  off: on(state("off", {}, overview(emptyDisk))),
  "off-new-site": on(state("off", {}, overview({ ...emptyDisk, sites: [] }))),
  "off-drafts": on(state("off"), ...says(labelDraft(), saveDraft()), ...[]),
  "off-refused": then(on(state("off", {}, overview(emptyDisk))), (_, store) => {
    store.notice.value =
      "Chrome did not get your permission for this site, so nothing started. Press Start session to be asked again.";
  }),
  "first-remark": on(state("on", { steps: 1 }, overview(emptyDisk))),
  draft: three,
  thinking: on(
    state("thinking", { steps: 14, drafting: 1 }),
    reply("w1", "you", "This total [1] does not match the quote [2].", { remarkId: "r-total" }),
  ),
  listening: listening([TOTAL, QUOTE], true, "This total [1] does not match the quote [2]"),
  "listening-start": listening([], false),
  approval: approval,
  plugin: plugin,
  question: question,
  logged: then(logged, (_, store) => {
    store.selectedId.value = undefined;
  }),
  typing: typing,
  correcting: then(typing, (_, store) => {
    store.correctingId.value = "total";
  }),
  editing: then(three, (_, store) => {
    store.editingId.value = "total";
  }),
  choosing: then(three, (_, store) => {
    store.selectedId.value = undefined;
    store.chosen.value = new Set(["total", "save"]);
  }),
  many: many,
  long: on(state("waiting", { steps: 200, waiting: 1 }, unenforced), ...says(longDraft)),
  failed: on(
    state("waiting", { steps: 15 }),
    ...says(
      totalDraft({ status: "failed", problem: "The tracker says the project is read-only for you." }),
      labelDraft({ status: "sending" }),
    ),
    reply("a9", "exploroo", "I could not reach your AI for the last remark. The remark is kept here.", {
      remarkId: "r9",
      problem: true,
    }),
  ),
  unknown: on(
    state("waiting", { steps: 15 }),
    ...says(
      totalDraft({ status: "waiting" }),
      totalDraft({ status: "unknown", problem: "The connector closed after 30 s." }),
    ),
  ),
  unhealthy: on(state("on", { steps: 4 }, broken), ...totalTalk),
  connecting: () => {},
  "hub-missing": (panel) => panel.status("hub-missing"),
  lost: then(three, (panel) => panel.status("lost")),
  "first-here": on(
    state("waiting", { steps: 14, waiting: 2 }),
    ...says(totalDraft({ firstHere: true }), labelDraft()),
  ),
  "first-in-list": then(
    on(
      state("waiting", { steps: 14, waiting: 3 }),
      ...says(labelDraft(), saveDraft(), totalDraft({ firstHere: true })),
    ),
    (_, store) => {
      store.selectedId.value = undefined;
    },
  ),
  outside: then(three, (panel) => panel.page(MAIL, "addable")),
  "outside-tab": then(on(state("on", { steps: 1 })), (panel) => panel.page(PAGE, "addable")),
  "outside-hidden": then(on(state("on", { steps: 1 })), (panel) => panel.page(undefined, "needs-icon")),
  "outside-nothing": then(on(state("on", { steps: 1 })), (panel) => panel.page(undefined)),
  "off-hidden": then(on(state("off")), (panel) => panel.page(undefined, "needs-icon")),
  "off-signed-out": on(state("off", {}, signedOut)),
  "settings-signed-out": then(on(state("on", {}, signedOut)), (_, store) => {
    store.screen.value = "settings";
  }),
  settings: then(three, (_, store) => {
    store.screen.value = "settings";
  }),
  "settings-changed": then(approval, (panel, store) => {
    panel.say(
      state("on", {}, { ...unenforced, voice: { ...overview().voice, installing: 0.42 }, sites: [] }),
    );
    store.screen.value = "settings";
  }),
};
