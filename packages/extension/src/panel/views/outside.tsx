/** Shown over a tab that is not in the session: nothing is captured here, and what would change that. */
import type { Overview } from "@exploroo/protocol";
import { addSite } from "../actions.js";
import { isAllowed } from "../coverage.js";
import { useStore } from "../parts/context.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";

const { outside } = WORDS;

function Add({ label }: { label: string }) {
  const store = useStore();
  return (
    <div class="buttons">
      <button
        type="button"
        class="side"
        disabled={!canAct(store) || store.isStarting.value}
        onClick={() => addSite(store)}
      >
        {label}
      </button>
    </div>
  );
}

export function Outside({ overview }: { overview: Overview }) {
  const store = useStore();
  const reach = store.reach.value;
  const origin = store.page.value?.place.origin;
  // Another tab on an allowed site is not captured either, and calling its site foreign would be wrong.
  const isOtherSite = origin !== undefined && origin !== overview.origin && !isAllowed(overview, origin);
  return (
    <section class="notice flow">
      <h2 class="notice-title">{isOtherSite ? outside.site : outside.tab}</h2>
      {origin && <p class="site">{origin.replace(/^https?:\/\//, "")}</p>}
      <p>{outside.nothing}</p>
      {reach === "addable" && <Add label={isOtherSite ? outside.addSite : outside.addTab} />}
      {reach === "needs-icon" && <p>{outside.icon}</p>}
      {reach === "nothing" && <p>{outside.cannot}</p>}
    </section>
  );
}
