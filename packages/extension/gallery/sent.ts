/** Issues that left by themselves and are opened again: read, edited, and what came of the change. */
import type { Draft } from "@exploroo/protocol";
import * as made from "./fixtures.js";
import { andThen, on, type Scene } from "./scene.js";

const { state, says, totalDraft, labelDraft, saveDraft, totalTalk } = made;
const LINK = "https://tracker.example.com/issues/418";
const LONG = `The ${"very ".repeat(18)}long title about Donaudampfschifffahrtsgesellschaftskapitänskajüte`;
const CALL = JSON.stringify({ id: "7c1f", title: "Order total ignores the quote" }, null, 2);

const picturesIn = "/Users/you/Exploroo/pictures to upload/2026-12-25 174205 The total is wrong";

/** A logged issue whose picture is on its way to the tracker, or not. */
const uploading = (upload: Draft["upload"], changes: Partial<Draft> = {}): Scene =>
  on(
    state("on", { steps: 15 }),
    ...totalTalk,
    ...says(totalDraft({ status: "logged", link: LINK, picturesIn, upload, ...changes })),
  );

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
  "edit-many": andThen(on(state("on", { steps: 15 }), ...totalTalk), opened({ changing: { can: "ask" } })),
  "sent-asked": andThen(opened({ changing: { can: "ask" } }), (panel) =>
    panel.say({
      type: "ask",
      id: "k9",
      kind: "change",
      isFound: true,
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
  "upload-asked": andThen(uploading({ status: "asked" }), (panel) =>
    panel.say({
      type: "ask",
      id: "k10",
      kind: "change",
      isFound: true,
      open: true,
      title: "Let Exploroo upload pictures to Team tracker?",
      why: "It would use create_upload and add_attachments, and send each picture to the address that the tracker gives for it. From then on the pictures of every issue you log there follow by themselves.",
      changes: [
        {
          path: ["destinations", "team", "pictures"],
          before: undefined,
          value: { start: { tool: "create_upload" }, finish: { tool: "add_attachments", issue: "issueId" } },
        },
      ],
    }),
  ),
  "upload-one": on(
    state("on", { steps: 15 }),
    ...says(totalDraft({ status: "logged", link: LINK, picturesIn })),
  ),
  "upload-many": on(
    state("on", { steps: 15 }),
    ...totalTalk,
    ...totalTalk.map((one, at) => ({ ...one, id: `more-${at}`, remarkId: "r-more" })),
    ...says(
      ...["total", "second", "third"].map((id) =>
        totalDraft({ id, status: "logged", link: LINK, picturesIn }),
      ),
    ),
  ),
  "upload-sending": uploading({ status: "sending" }),
  "upload-done": uploading({ status: "done" }),
  "upload-failed": uploading({ status: "failed", problem: "The issue is locked." }),
  "upload-cannot": uploading({
    status: "cannot",
    problem: "Team tracker has no tools that Exploroo can upload a picture with.",
  }),
  "upload-long": uploading({ status: "failed", problem: LONG }, { text: { ...text, title: LONG } }),
};
