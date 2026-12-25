/** Adding a tracker by picking a connector: the list, the wait, what was read, and what can go wrong. */
import type { Draft, TrackerProposal, TrackersMessage } from "@exploroo/protocol";
import { overview, state, totalDraft } from "./fixtures.js";
import { andThen, on, type Scene } from "./scene.js";

const from = { name: "our-tracker", folder: "/Users/you/git/orders" };
const found = [
  { ...from, signedOut: false },
  { name: "playwright", signedOut: false },
  { name: "claude.ai Board", signedOut: true },
  { name: "claude.ai Team documents with a rather long name of its own", signedOut: false },
];
const fields: TrackerProposal["fields"] = {
  title: { text: "{title}" },
  description: { text: "{body}" },
  type: { text: "{kind}", translate: { improvement: "feature" } },
  priority: { text: "{priority}", translate: { low: "p3", normal: "p2", high: "p1", urgent: "p1" } },
};
const proposal = { from, tool: "create_issue", fields, asks: [], learned: [] };
const ask = { options: [], required: true };
const asks = [
  {
    ...ask,
    field: "siteId",
    name: "siteId",
    help: "Which of your sites to use. Open your site and copy the part before the first dot of its address.",
  },
  {
    ...ask,
    field: "projectKey",
    name: "projectKey",
    help: "The letters in front of every issue number, such as ORD in ORD-12.",
  },
];
const learned = [
  { at: "projectKey", name: "Project", says: "Orders", from: "your note in orders" },
  {
    at: "type",
    name: "Type",
    says: "bug as Defect, improvement as Story, question as Task",
    from: "skill log-bug",
  },
  {
    at: "extra",
    name: "Service area",
    says: "Billing",
    from: "your last 5 issues",
    other: {
      ...ask,
      field: "field_20417",
      group: "extra",
      name: "Service area",
      help: "",
      required: false,
      options: ["Orders", "Billing"].map((label, id) => ({ label, value: { id: `30${id + 1}` } })),
    },
  },
];
const sites = ["Orders Europe", "Orders America"].map((label, id) => ({ label, value: `site-${id}` }));

const told = (message: Omit<TrackersMessage, "type">): Scene =>
  andThen(on(state("on"), { type: "trackers", found, ...message }), (_, store) => {
    store.screen.value = "settings";
  });

const area = {
  field: "field_20417",
  name: "Service area",
  reason: "Service area is required.",
  options: ["Orders", "Billing", "Shipping"].map((label, id) => ({ label, value: { id } })),
  takes: "text" as const,
  canFill: true,
};
const team = { ...area, field: "field_20418", name: "Reporting team", options: [] };
const answer = JSON.stringify({
  error: true,
  message: "Failed to create issue: Bad Request.",
  problems: [{ field: "field_20417", name: "Service area", allowedValues: ["Orders", "Billing"] }],
});
const problem = "Team tracker did not take it. Service area is required. Reporting team is required.";

const refused = (changes: Partial<Draft>): Scene =>
  on(state("waiting", { waiting: 1 }, receiving), {
    type: "draft",
    draft: totalDraft({
      status: "failed",
      problem,
      refusal: { wants: [area, team], answer },
      ...changes,
    }),
  });

const uses = overview();
const tracker = {
  tool: "create_issue",
  fields: {
    ...fields,
    projectKey: { text: "ORD" },
    extra: { value: { field_20417: { id: "302" } }, says: { field_20417: "Service area: Billing" } },
  },
};
/** A tracker in use, whose fields can be changed. */
const receiving = overview({ destination: { ...uses.destination, tracker } });

export const trackers: Record<string, Scene> = {
  refused: refused({}),
  "refused-filled": refused({
    refusal: {
      wants: [
        { ...area, now: "Billing" },
        { ...team, now: "Checkout" },
      ],
      answer,
    },
    firstHere: true,
  }),
  "test-issue": on(state("off", { waiting: 1 }), {
    type: "draft",
    draft: totalDraft({
      isTest: true,
      firstHere: true,
      pictures: [],
      trouble: [],
      text: {
        ...totalDraft().text,
        title: "Test issue from Exploroo, you can delete it",
        happened: "Exploroo sent this to check that issues arrive here. There is nothing to do.",
        expected: "",
        steps: [],
      },
      words: [{ text: "Send a test issue, so I know that it works.", spoken: false, marks: [] }],
      place: { origin: "", address: "", title: "" },
      path: [],
    }),
  }),
  receives: andThen(on(state("on", {}, receiving)), (_, store) => {
    store.screen.value = "settings";
  }),
  trackers: told({}),
  "trackers-finding": andThen(on(state("on"), { type: "trackers", busy: "finding" }), (_, store) => {
    store.screen.value = "settings";
  }),
  "tracker-reading": told({ busy: "reading", picked: from }),
  "tracker-ready": told({ picked: from, proposal }),
  "tracker-needs": told({ picked: from, proposal: { ...proposal, asks } }),
  "tracker-learning": told({ picked: from, proposal: { ...proposal, asks }, busy: "learning" }),
  "tracker-learned": told({
    picked: from,
    proposal: {
      ...proposal,
      learned,
      fields: {
        ...fields,
        projectKey: { text: "ORD" },
        extra: { value: { field_20417: { id: "302" } }, says: { field_20417: "Service area: Billing" } },
      },
      asks: [
        { ...ask, field: "siteId", name: "Site", help: "Where your orders team works.", options: sites },
        {
          ...ask,
          field: "field_20418",
          group: "extra",
          name: "Reporting team",
          help: "",
          options: [{ label: "Checkout", value: { id: "9" } }],
          required: false,
        },
      ],
    },
  }),
  "tracker-problem": told({
    picked: from,
    problem:
      "our-tracker did not answer. Run `claude` in the folder where you added it, type /mcp, and check that it is connected and signed in.",
  }),
};
