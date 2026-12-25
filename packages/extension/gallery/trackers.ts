/** Adding a tracker by picking a connector: the list, the wait, what was read, and what can go wrong. */
import type { TrackersMessage } from "@exploroo/protocol";
import { state } from "./fixtures.js";
import { andThen, on, type Scene } from "./scene.js";

const from = { name: "our-tracker", folder: "/Users/you/git/orders" };
const found = [
  { ...from, signedOut: false },
  { name: "playwright", signedOut: false },
  { name: "claude.ai Jira", signedOut: true },
  { name: "claude.ai Team documents with a rather long name of its own", signedOut: false },
];
const fields = {
  title: { text: "{title}" },
  description: { text: "{body}" },
  type: { text: "{kind}", translate: { improvement: "feature" } },
  priority: { text: "{priority}", translate: { low: "p3", normal: "p2", high: "p1", urgent: "p1" } },
};
const proposal = { from, tool: "create_issue", fields, missing: [], help: {} };
const help = {
  siteId: "Which of your sites to use. Open your site and copy the part before the first dot of its address.",
  projectKey: "The letters in front of every issue number, such as ORD in ORD-12.",
};

const told = (message: Omit<TrackersMessage, "type">): Scene =>
  andThen(on(state("on"), { type: "trackers", found, ...message }), (_, store) => {
    store.screen.value = "settings";
  });

export const trackers: Record<string, Scene> = {
  trackers: told({}),
  "tracker-reading": told({ busy: "reading", picked: from }),
  "tracker-ready": told({ picked: from, proposal }),
  "tracker-needs": told({ picked: from, proposal: { ...proposal, missing: ["siteId", "projectKey"], help } }),
  "tracker-problem": told({
    picked: from,
    problem:
      "our-tracker did not answer. Run `claude` in the folder where you added it, type /mcp, and check that it is connected and signed in.",
  }),
};
