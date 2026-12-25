/** The panel while somebody talks: the held key, listening that stays on, and Exploroo's own voice. */
import { labelDraft, reply, says, state, type TOTAL, totalDraft, totalTalk } from "./fixtures.js";
import { andThen, on, type Scene } from "./scene.js";

export const listening = (marks: (typeof TOTAL)[], hearing: boolean, words?: string): Scene =>
  andThen(on(state("listening", { steps: 14 })), (panel) => {
    panel.capture({ mode: "voice", remarkId: "live", startedAt: Date.now() - 4200, marks, hearing });
    if (words) panel.say(reply("live-words", "you", words, { remarkId: "live", final: false }));
  });

/** Listening stays on, some remarks are behind, and a draft is on the desk. */
export const conversing = (isTalking: boolean): Scene =>
  andThen(
    on(
      state("listening", { steps: 14, waiting: 2 }),
      reply("e1", "you", "Okay, let me look at this order.", { remarkId: "r-e1" }),
      reply("e2", "exploroo", "I am with you. Nothing to log yet.", { remarkId: "r-e1", aloud: true }),
      reply("e3", "you", "I would like to see the trips on the map better.", { remarkId: "r-e2" }),
      reply("e4", "exploroo", "The pins are 6 px wide and overlap in the centre. I drafted larger ones.", {
        remarkId: "r-e2",
        aloud: true,
      }),
      ...totalTalk,
      ...says(totalDraft(), labelDraft()),
    ),
    (panel) => {
      panel.capture({
        mode: "voice",
        remarkId: "live",
        startedAt: Date.now() - 42_000,
        marks: [],
        hearing: true,
        handsFree: true,
      });
      if (!isTalking) return;
      panel.say(
        reply("said-live", "you", "and this label here is cut off at", { remarkId: "live", final: false }),
      );
      panel.level(0.7);
    },
  );
