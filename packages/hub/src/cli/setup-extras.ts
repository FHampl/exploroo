/** The two things setup looks at after the files are written: which AI is there, and the voice pack. */
import type { Health } from "@exploroo/core";
import type { Around } from "./surroundings.js";
import { installVoice } from "./voice.js";

interface Seen {
  id: string;
  label: string;
  health: Health;
}

export const inWords = ({ says, fix }: Health) => [says, fix].filter(Boolean).join(" ");

/** The agents on this machine, and the AI in use when it is something else. */
async function lookAtAis({ settings, probes }: Around): Promise<Seen[]> {
  const { ai, ais } = settings.book.current;
  const asked = Object.entries(ais).filter(([id, { via }]) => via === "agent" || id === ai);
  return Promise.all(
    asked.map(async ([id, one]) => ({ id, label: one.label, health: await probes.ai(id, one) })),
  );
}

export async function chooseAi(around: Around): Promise<void> {
  const { settings, terminal } = around;
  const seen = await lookAtAis(around);
  const chosen = seen.find(({ id }) => id === settings.book.current.ai);
  const others = seen.filter((one) => one !== chosen && one.health.ready);
  if (!chosen) return;
  terminal.say(`Your AI: ${inWords(chosen.health)}`);
  if (others.length > 0) {
    terminal.say(`Also here: ${others.map(({ label }) => label).join(", ")}. You can switch in the panel.`);
  }
  const [other] = others;
  if (chosen.health.ready || !other) return;
  if (!(await terminal.agrees(`Use ${other.label} instead?`))) return;
  const changed = settings.book.propose([{ path: ["ai"], value: other.id }], "person");
  const saved = changed.status === "applied" && (await settings.save(settings.book.file)).ok;
  terminal.say(
    saved ? `Your AI is ${other.label} now.` : "The settings could not be saved. Choose the AI in the panel.",
  );
}

/** The one large download is asked for on its own, also after `--yes`, which speaks only of the files. */
export async function offerVoice(around: Around): Promise<void> {
  const { settings, speech, terminal } = around;
  const { language } = settings.book.current.speech;
  const health = await speech.packs.health(language);
  terminal.say(`Voice: ${inWords(health)}`);
  const offer = speech.packs.offer(language);
  if (health.ready || !offer || !terminal.isInteractive) return;
  terminal.say(offer.credit);
  if (!(await terminal.agrees(`Download ${offer.megabytes} MB now?`))) return;
  const installed = await installVoice(around);
  // The rest of the setup is done, and typing works without it.
  if (!installed.ok) terminal.say([installed.problem, installed.fix].filter(Boolean).join(" "));
}
