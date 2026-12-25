/** What is wrong with a part and how to fix it, with the command to copy or the button that does it. */
import type { Overview } from "@exploroo/protocol";
import { installVoice } from "../actions.js";
import { canAct, VOICE_INSTALL } from "../store.js";
import { WORDS } from "../words.js";
import { Command } from "./command.js";
import { useStore } from "./context.js";

const { health: say } = WORDS;

type Health = Overview["ai"]["health"];

/** Only Exploroo's own commands are offered to copy, whatever else a message says. */
const COMMAND = /\bexploroo (?:connect [a-z0-9][a-z0-9-]*|setup|doctor)\b/;

export function HealthText({ health }: { health: Health }) {
  const command = health.ready ? undefined : COMMAND.exec(health.fix ?? "")?.[0];
  return (
    <>
      {health.says} {health.fix?.replaceAll("`", "")}
      {command && <Command text={command} />}
    </>
  );
}

/** Said only when something needs doing. A part that works stays quiet. */
export function HealthNote({ health }: { health: Health }) {
  if (health.ready) return null;
  return (
    <div class="health">
      <HealthText health={health} />
    </div>
  );
}

/** Always says how it is, for the settings. */
export function HealthLine({ health }: { health: Health }) {
  return (
    <div class={health.ready ? "note" : "health"}>
      <strong>{health.ready ? say.ready : say.notReady}.</strong> <HealthText health={health} />
    </div>
  );
}

/** The missing voice, or the better one, is one press away, and shows how far it is. */
export function VoiceInstall({ voice }: { voice: Overview["voice"] }) {
  const store = useStore();
  if (voice.installing !== undefined) {
    const percent = Math.round(voice.installing * 100);
    return (
      <label class="field">
        <span>{say.installing(percent)}</span>
        <progress max={100} value={percent} />
      </label>
    );
  }
  const { megabytes } = voice.natural ?? {};
  if (voice.health.ready && megabytes === undefined) return null;
  return (
    <>
      {voice.health.ready && megabytes !== undefined && <p class="note">{say.natural(megabytes)}</p>}
      <button
        type="button"
        class="side install"
        disabled={!canAct(store) || store.busy.value.has(VOICE_INSTALL)}
        onClick={() => installVoice(store)}
      >
        {voice.health.ready ? say.installNatural : say.install}
      </button>
    </>
  );
}
