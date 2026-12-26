/** Issues that left by themselves and are opened again: read, edited, and what came of the change. */
import type { Draft } from "@exploroo/protocol";
import * as made from "./fixtures.js";
import { andThen, on, type Scene } from "./scene.js";

const { state, says, totalDraft, labelDraft, saveDraft, totalTalk } = made;
const LINK = "https://tracker.example.com/issues/418";
const LONG = `The ${"very ".repeat(18)}long title about Donaudampfschifffahrtsgesellschaftskapitänskajüte`;
const CALL = JSON.stringify({ id: "7c1f", title: "Order total ignores the quote" }, null, 2);

/** The newest of four, opened. */
function opened(changes: Partial<Draft>, isEditing = false): Scene {
  const others = [labelDraft(), saveDraft(), labelDraft({ id: "older" })];
  const draft = totalDraft({ status: "logged", link: LINK, changing: { can: "yes" }, ...changes });
  const logged = others.map((one) => ({ ...one, status: "logged" as const, link: LINK }));
  return andThen(on(state("on", { steps: 15 }), ...totalTalk, ...says(...logged, draft)), (_, store) => {
    store.openedId.value = draft.id;
    if (isEditing) store.changingId.value = draft.id;
  });
}

const text = { ...totalDraft().text, title: "Order total ignores the quote", priority: "low" as const };
const change = { text, preview: `update_issue\n${CALL}`, stays: [] };

export const sent: Record<string, Scene> = {
  "sent-open": opened({}),
  "sent-ask": opened({ changing: { can: "ask" } }),
  "sent-asked": andThen(opened({ changing: { can: "ask" } }), (panel) =>
    panel.say({
      type: "ask",
      id: "k9",
      kind: "change",
      open: true,
      title: "Let Exploroo change issues in Team tracker?",
      why: "It would use update_issue, only for issues it logged itself, and only when you press Save.",
      changes: [
        {
          path: ["destinations", "team", "changes"],
          before: undefined,
          value: { tool: "update_issue", issue: "id", fields: { title: { text: "{title}" } } },
        },
      ],
    }),
  ),
  "sent-editing": opened({}, true),
  "sent-first": opened({
    change: { ...change, status: "waiting", fingerprint: "print-c", stays: ["priority"] },
  }),
  "sent-changed": opened({ text, change: { ...change, status: "done", stays: ["priority"] } }),
  "sent-failed": opened({ change: { ...change, status: "failed", problem: "The project is archived." } }),
  "sent-cannot": opened({
    changing: {
      can: "no",
      why: "Team tracker has no tool that Exploroo can use to change an issue. Change it there.",
    },
  }),
  "sent-long": opened({
    text: { ...text, title: LONG, happened: LONG.repeat(4) },
    change: { ...change, status: "unknown", text: { ...text, title: LONG }, problem: LONG },
  }),
};
