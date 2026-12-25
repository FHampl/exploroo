/** The short settings: allowed sites, the voice, the talk key and the disk cap. */
import type { Overview } from "@exploroo/protocol";
import { useSignal } from "@preact/signals";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { HealthLine, VoiceInstall } from "../parts/health.js";
import { megabytes } from "../safe.js";
import { Field } from "../views/draft-editor.js";
import { languageName } from "../views/off.js";
import { WORDS } from "../words.js";
import { Section } from "./section.js";

const { settings: say } = WORDS;

export function Sites({ sites }: { sites: string[] }) {
  const store = useStore();
  // Named by its address, so a list that changed meanwhile never loses another site.
  const remove = (site: string) => change(store, [{ path: ["sites", site], value: null }]);
  return (
    <Section title={say.sites.title} now={sites.length === 1 ? sites[0] : say.sites.count(sites.length)}>
      {sites.length > 0 && (
        <ul class="rows">
          {sites.map((site) => (
            <li key={site} class="option">
              <span class="site">{site}</span>
              <button
                type="button"
                class="link"
                aria-label={say.sites.remove(site)}
                onClick={() => remove(site)}
              >
                {say.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p class="note">{sites.length > 0 ? say.sites.how : say.sites.none}</p>
    </Section>
  );
}

/** Heard from the next reply on. */
function Speaker({ natural }: { natural: Overview["voice"]["natural"] }) {
  const store = useStore();
  if (!natural || natural.voices.length === 0) return null;
  const choose = (event: Event) => {
    const { value } = event.currentTarget as HTMLSelectElement;
    if (value) change(store, [{ path: ["speech", "voice"], value }]);
  };
  return (
    <Field label={say.voice.speaks}>
      <select onChange={choose}>
        {natural.voices.map(({ id, label }) => (
          <option key={id} value={id} selected={id === natural.chosen}>
            {label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function Voice({ voice, isOpen }: { voice: Overview["voice"]; isOpen: boolean }) {
  const { host } = useStore();
  const { health, installing, natural } = voice;
  const speaker = natural?.voices.find(({ id }) => id === natural.chosen)?.label;
  return (
    <Section
      title={say.voice.title}
      now={speaker ?? languageName(voice.language)}
      isReady={health.ready}
      isOpen={isOpen}
    >
      {installing === undefined && !health.ready && <HealthLine health={health} />}
      <VoiceInstall voice={voice} />
      <Speaker natural={natural} />
      <div class="option">
        <span>{say.voice.language}</span>
        <span>{languageName(voice.language)}</span>
      </div>
      <div class="option">
        <span>{say.voice.key}</span>
        <button type="button" class="link" onClick={() => host.openShortcuts()}>
          {say.voice.keyOpen}
        </button>
      </div>
      <p class="note">{say.voice.private}</p>
    </Section>
  );
}

export function DiskCap({ disk }: { disk: Overview["disk"] }) {
  const store = useStore();
  const problem = useSignal("");
  const save = (event: SubmitEvent) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const cap = Number(form.get("cap"));
    const isFine = Number.isInteger(cap) && cap >= 10 && cap <= 2000;
    problem.value = isFine ? "" : say.disk.range;
    if (isFine) change(store, [{ path: ["storage", "capMegabytes"], value: cap }]);
  };
  return (
    <Section title={say.disk.title} now={say.disk.now(megabytes(disk.usedBytes), megabytes(disk.capBytes))}>
      <form class="inline-form" onSubmit={save} noValidate>
        <Field label={say.disk.cap}>
          <input name="cap" type="number" min={10} max={2000} defaultValue={megabytes(disk.capBytes)} />
        </Field>
        <button type="submit" class="side" aria-label={`${say.save}: ${say.disk.title}`}>
          {say.save}
        </button>
      </form>
      {problem.value && <p role="alert">{problem.value}</p>}
      <p class="note">{say.disk.how}</p>
    </Section>
  );
}
