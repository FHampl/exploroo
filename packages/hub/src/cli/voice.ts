/** `exploroo voice install` and `exploroo voice remove`: the one large download, and taking it back. */
import { Refusal } from "../platform/index.js";
import type { Around } from "./surroundings.js";

const STEP = 0.1;

export async function voice({ settings, speech, terminal }: Around, action: string): Promise<number> {
  const { language } = settings.book.current.speech;
  if (action === "remove") {
    const removed = await speech.packs.remove(language);
    if (!removed.ok) throw new Refusal(removed.problem, removed.fix);
    terminal.say("There is no voice pack on this disk now.");
    return 0;
  }
  if (action !== "install") throw new Refusal("Use exploroo voice install or exploroo voice remove.");
  const health = await speech.packs.health(language);
  if (health.ready) {
    terminal.say(health.says);
    return 0;
  }
  let told = 0;
  const installed = await speech.packs.install(language, (done) => {
    if (done < told + STEP) return;
    told = done;
    terminal.say(`${Math.round(done * 100)}%`);
  });
  if (!installed.ok) throw new Refusal(installed.problem, installed.fix);
  terminal.say("The voice pack is installed. You can talk to Exploroo now.");
  return 0;
}
