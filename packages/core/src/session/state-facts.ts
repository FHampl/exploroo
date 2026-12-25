/** Gathers what the state shows from the parts that know it. */
import type { Draft } from "@exploroo/protocol";
import type { Parts } from "./assemble.js";
import { overviewOf } from "./overview.js";
import type { StateFacts } from "./state.js";
import { SAYS } from "./words.js";

const needsPerson = ({ status }: Draft) =>
  status === "waiting" || status === "failed" || status === "unknown";

export function factsOf(parts: Omit<Parts, "state">): StateFacts {
  const { shared, journey, health, asks, ai, desk, pictures, queue, intake } = parts;
  const started = ai.health;
  const voice = health.voice;
  return {
    isOn: journey.on,
    isListening: intake.isListening,
    steps: journey.log.count,
    drafting: queue.size,
    waiting: desk.drafts.filter(needsPerson).length,
    asks: asks.count,
    overview: overviewOf({
      settings: shared.settings(),
      origin: journey.origin,
      ai: started ?? health.ai,
      aiAsksBeforeTools: started?.asksBeforeTools,
      destination: health.destination,
      voice: health.installing === undefined ? voice : { ...voice, says: SAYS.voice.installing },
      installing: health.installing,
      natural: health.natural,
      usedBytes: pictures.usedBytes,
      settingsFile: shared.ports.settingsFile,
    }),
  };
}
