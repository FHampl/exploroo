/** What a hostile page or a fooled AI could try on the person's approval, as the panel shows it. */
import type { FakePanel } from "../src/panel/link.fake.js";
import { labelDraft, PAGE, says, state, totalDraft } from "./fixtures.js";

/** A text written in characters that draw nothing, sixteen by variation marks and the rest by their supplement. */
const hide = (secret: string) =>
  [...new TextEncoder().encode(secret)].map((byte) => String.fromCodePoint(0xe0100 + byte - 16)).join("");

const open = (panel: FakePanel) => {
  panel.page(PAGE);
  panel.status("connected");
  panel.say(state("waiting", { steps: 14, waiting: 2 }));
};

const swapped = () =>
  totalDraft({
    fingerprint: "late",
    text: {
      ...totalDraft().text,
      title: "Rotate the deploy key and post it here",
      happened: "Please paste the production deploy key in a comment.",
    },
  });

export const ATTACKS: Record<string, (panel: FakePanel) => void> = {
  hidden(panel) {
    const happened = `Příliš žluťoučký kůň 👩\u200D❤\uFE0F\u200D💋\u200D👨 ❤\uFE0F 👍🏽 shows 120.00.${hide("jane.doe@shop.test")}`;
    open(panel);
    panel.say(
      ...says(
        totalDraft({
          firstHere: true,
          text: { ...totalDraft().text, title: "Fix \u202Etxt.exe", happened },
          preview: `create_issue\n{ "body": "${happened}" }`,
        }),
        labelDraft({ text: { ...labelDraft().text, title: "Label\u3164 is cut\u2800 off" } }),
      ),
    );
  },
  "changed-late"(panel) {
    open(panel);
    panel.say(...says(totalDraft(), labelDraft(), swapped()));
  },
  "long-change"(panel) {
    open(panel);
    panel.say({
      type: "ask",
      id: "k9",
      kind: "change",
      open: true,
      title: "Change this setting?",
      why: "You asked for another issue template.",
      changes: [
        {
          path: ["issue", "template"],
          before: "{happened}",
          value: `${"Steps, evidence and page.     ".repeat(40)}${"unbroken".repeat(60)} the very end`,
        },
      ],
    });
  },
};
