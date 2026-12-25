/** Looks whether the AI, the destination and the voice are ready, and runs the one download a person can ask for. */
import type { DestinationSettings, NaturalVoice } from "@exploroo/protocol";
import { entry } from "../policy/same-json.js";
import type { Result } from "../ports.js";
import type { Health } from "./ports.js";
import type { Shared } from "./shared.js";
import { SAYS } from "./words.js";

const LOOK_WITHIN_MS = 8000;
/** A voice pack is large, and a slow line is no failure. */
const INSTALL_WITHIN_MS = 1_800_000;
/** Progress is told in steps of this size, so a download does not flood the surface. */
const PROGRESS_STEP = 0.02;

const CHECKING: Health = { ready: false, says: SAYS.voice.checking };
const NOT_CHECKED: Health = { ready: false, says: SAYS.voice.notChecked, fix: SAYS.ai.doctor };

export class HealthWatch {
  readonly #shared: Shared;
  #ai = CHECKING;
  #destination = CHECKING;
  #voice = CHECKING;
  #natural: NaturalVoice | undefined;
  #installing: number | undefined;
  /** Counts the looks, so an old answer never lands on top of a newer one. */
  #look = 0;

  constructor(shared: Shared) {
    this.#shared = shared;
  }

  get ai(): Health {
    return this.#ai;
  }

  get destination(): Health {
    return this.#destination;
  }

  get voice(): Health {
    return this.#voice;
  }

  /** What there is beside the browser's voice. */
  get natural(): NaturalVoice | undefined {
    return this.#natural;
  }

  /** From 0 to 1 while the voice pack is on its way. */
  get installing(): number | undefined {
    return this.#installing;
  }

  /** Looks again at all three. Called when a session starts and when the settings change. */
  check(): void {
    const { ports, settings } = this.#shared;
    const { ai, ais, destination, destinations, speech } = settings();
    const look = ++this.#look;
    const chosenAi = entry(ais, ai);
    const chosen = entry(destinations, destination);
    if (chosenAi)
      this.#probe(
        look,
        () => ports.probes.ai(ai, chosenAi),
        (health) => (this.#ai = health),
      );
    const known = chosen && this.#knownTrouble(chosen, chosenAi?.via);
    if (known) {
      this.#destination = known;
    } else if (chosen) {
      const probe = () => ports.probes.destination(destination, chosen);
      this.#probe(look, probe, (health) => (this.#destination = health));
    }
    this.#probe(
      look,
      () => ports.voicePacks.health(speech.language),
      (health) => (this.#voice = health),
    );
    const natural = async () => ports.voicePacks.natural?.(speech.language, speech.voice);
    void this.#shared.guard.within("health.look", LOOK_WITHIN_MS, natural, undefined).then((found) => {
      if (look !== this.#look) return;
      this.#natural = found;
      this.#shared.touch();
    });
  }

  /** What is wrong with a destination without asking anyone: a connector on an agent with a model, a plug-in that is gone. */
  #knownTrouble(chosen: DestinationSettings, via: "agent" | "api" | undefined): Health | undefined {
    if (chosen.kind === "connector" && chosen.heldBy === "agent" && via === "api") {
      return { ready: false, says: SAYS.delivery.agentHolds, fix: SAYS.delivery.agentHoldsFix };
    }
    if (chosen.kind !== "plugin") return undefined;
    const plugin = entry(this.#shared.settings().plugins, chosen.plugin);
    if (!plugin) return { ready: false, says: SAYS.plugin.gone(chosen.plugin), fix: SAYS.plugin.goneFix };
    if (plugin.tools.includes(chosen.tool)) return undefined;
    return { ready: false, says: SAYS.plugin.noTool(plugin.label, chosen.tool), fix: SAYS.plugin.goneFix };
  }

  /** The person's click. A second one while the download runs does nothing. */
  installVoice(): void {
    if (this.#installing !== undefined) return;
    const { guard, ports, settings, talk, touch } = this.#shared;
    const { language } = settings().speech;
    this.#installing = 0;
    touch();
    const progress = (done: number) => {
      const now = Math.min(1, Math.max(0, done));
      if (this.#installing === undefined || now < this.#installing + PROGRESS_STEP) return;
      this.#installing = now;
      touch();
    };
    const late: Result<undefined> = { ok: false, problem: SAYS.voice.installLate };
    const install = () => ports.voicePacks.install(language, progress);
    void guard.within("voice.install", INSTALL_WITHIN_MS, install, late).then((installed) => {
      this.#installing = undefined;
      if (!installed.ok) {
        talk.exploroo({ id: ports.clock.id("reply"), text: SAYS.voice.installFailed(installed.problem) });
      }
      this.check();
      touch();
    });
  }

  #probe(look: number, probe: () => Promise<Health>, set: (health: Health) => void): void {
    void this.#shared.guard.within("health.look", LOOK_WITHIN_MS, probe, NOT_CHECKED).then((health) => {
      if (look !== this.#look) return;
      set(health);
      this.#shared.touch();
    });
  }
}
