/** The sites that Exploroo may see: add one by its address, or take one out. */
import { useSignal } from "@preact/signals";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { Field } from "../parts/field.js";
import { WORDS } from "../words.js";
import { Section } from "./section.js";
import { siteTyped } from "./site-address.js";

const { remove: removes, sites: say } = WORDS.settings;

function AddSite({ sites }: { sites: string[] }) {
  const store = useStore();
  const problem = useSignal("");
  const isAsking = useSignal(false);
  const add = async (event: SubmitEvent) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const site = siteTyped(String(new FormData(form).get("site") ?? ""));
    problem.value = site ? "" : say.noAddress;
    if (!site || isAsking.value) return;
    isAsking.value = true;
    // The browser shows its question only when this comes first after the click.
    const isAllowed = await store.host.allowSite(site);
    isAsking.value = false;
    if (!isAllowed) problem.value = say.refused(site);
    else if (sites.includes(site)) problem.value = say.known(site);
    else {
      change(store, [{ path: ["sites", site], value: { origin: site } }]);
      form.reset();
    }
  };
  return (
    <>
      <form class="inline-form" onSubmit={add} noValidate>
        <Field label={say.add}>
          <input
            name="site"
            inputMode="url"
            autoComplete="off"
            spellcheck={false}
            placeholder={say.example}
          />
        </Field>
        <button type="submit" class="side" aria-label={say.add} disabled={isAsking.value}>
          {say.addIt}
        </button>
      </form>
      {problem.value && <p role="alert">{problem.value}</p>}
    </>
  );
}

export function Sites({ sites }: { sites: string[] }) {
  const store = useStore();
  // Named by its address, so a list that changed meanwhile never loses another site.
  const remove = (site: string) => change(store, [{ path: ["sites", site], value: null }]);
  return (
    <Section title={say.title} now={sites.length === 1 ? sites[0] : say.count(sites.length)}>
      {sites.length > 0 && (
        <ul class="rows">
          {sites.map((site) => (
            <li key={site} class="option">
              <span class="site">{site}</span>
              <button type="button" class="link" aria-label={say.remove(site)} onClick={() => remove(site)}>
                {removes}
              </button>
            </li>
          ))}
        </ul>
      )}
      <AddSite sites={sites} />
      <p class="note">{say.how}</p>
    </Section>
  );
}
