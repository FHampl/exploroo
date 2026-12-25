/** `exploroo voice install` and `exploroo voice remove`: the one large download, and taking it back. */
import type { Result } from "@exploroo/core";
import { Refusal } from "../platform/index.js";
import type { Around } from "./surroundings.js";

const STEP = 0.1;

/** Tells every tenth of the way, and what it was when it is done. */
export async function installVoice({ settings, speech, terminal }: Around): Promise<Result<undefined>> {
  const { language } = settings.book.current.speech;
  let told = 0;
  const installed = await speech.packs.install(language, (done) => {
    if (done < told + STEP) return;
    told = done;
    terminal.say(`${Math.floor(done * 100)}%`);
  });
  if (installed.ok) terminal.say("The voice pack is installed. You can talk to Exploroo now.");
  return installed;
}

export async function voice(around: Around, action: string): Promise<number> {
  const { settings, speech, terminal } = around;
  const { language } = settings.book.current.speech;
  if (action === "remove") {
    const removed = await speech.packs.remove(language);
    if (!removed.ok) throw new Refusal(removed.problem, removed.fix);
    terminal.say("There is no voice pack on this disk now.");
    return 0;
  }
  if (action !== "install") throw new Refusal("Use exploroo voice install or exploroo voice remove.");
  const health = await speech.packs.health(language);
  const offer = await speech.packs.offer(language);
  if (health.ready && !offer) {
    terminal.say(health.says);
    return 0;
  }
  if (offer) terminal.say(`Downloading ${offer.megabytes} MB. ${offer.credit}`);
  const installed = await installVoice(around);
  if (!installed.ok) throw new Refusal(installed.problem, installed.fix);
  return 0;
}
