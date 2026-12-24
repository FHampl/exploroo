/** The short settings: allowed sites, the voice, the talk key and the disk cap. */
import type { Overview } from "@exploroo/protocol";
import { useSignal } from "@preact/signals";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { megabytes } from "../safe.js";
import { Field } from "../views/draft-editor.js";
import { languageName } from "../views/off.js";
import { WORDS } from "../words.js";
import { Section } from "./section.js";
import { Health } from "./uses.js";

const { settings: say } = WORDS;

export function Sites({ sites }: { sites: string[] }) {
  const store = useStore();
  // Removed by place in the list, so what is set for the other sites stays as it is.
  const remove = (place: number) => change(store, [{ path: ["sites", String(place)], value: null }]);
  return (
    <Section title={say.sites.title}>
      {sites.length > 0 && (
        <ul class="rows">
          {sites.map((site, place) => (
            <li key={site} class="option">
              <span class="site">{site}</span>
              <button
                type="button"
                class="link"
                aria-label={say.sites.remove(site)}
                onClick={() => remove(place)}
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

export function Voice({ voice }: { voice: Overview["voice"] }) {
  const { host } = useStore();
  const percent = voice.installing === undefined ? undefined : Math.round(voice.installing * 100);
  return (
    <Section title={say.voice.title}>
      <div class="option">
        <span>{say.voice.language}</span>
        <span>{languageName(voice.language)}</span>
      </div>
      {percent === undefined ? (
        <Health health={voice.health} />
      ) : (
        <label class="field">
          <span>{say.voice.installing(percent)}</span>
          <progress max={100} value={percent} />
        </label>
      )}
      <p class="note">{say.voice.private}</p>
      <div class="option">
        <span>{say.voice.key}</span>
        <button type="button" class="link" onClick={() => host.openShortcuts()}>
          {say.voice.keyOpen}
        </button>
      </div>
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
    <Section title={say.disk.title}>
      <form class="inline-form" onSubmit={save} noValidate>
        <Field label={say.disk.cap}>
          <input name="cap" type="number" min={10} max={2000} defaultValue={megabytes(disk.capBytes)} />
        </Field>
        <button type="submit" class="side" aria-label={`${say.save}: ${say.disk.title}`}>
          {say.save}
        </button>
      </form>
      {problem.value && <p role="alert">{problem.value}</p>}
      <p class="note">{say.disk.used(megabytes(disk.usedBytes))}</p>
    </Section>
  );
}
