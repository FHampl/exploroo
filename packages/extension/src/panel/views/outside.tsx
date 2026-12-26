/** Said beside the talk button on a tab that is not in the session: nothing is captured here, and the press that changes it. */
import { addSite } from "../actions.js";
import { isAllowed } from "../coverage.js";
import { useStore } from "../parts/context.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";

const { outside } = WORDS;

function Allow({ label }: { label: string }) {
  const store = useStore();
  return (
    <button
      type="button"
      class="main wide"
      disabled={!canAct(store) || store.isStarting.value}
      onClick={() => addSite(store)}
    >
      {label}
    </button>
  );
}

export function Outside() {
  const store = useStore();
  const overview = store.model.value.state?.overview;
  if (!overview || !store.isOutside.value) return null;
  const reach = store.reach.value;
  const origin = store.page.value?.place.origin;
  // Another tab on an allowed site is not captured either, and calling its site foreign would be wrong.
  const isOtherSite = origin !== undefined && origin !== overview.origin && !isAllowed(overview, origin);
  return (
    <section class="outside">
      <h2 class="notice-title">{isOtherSite ? outside.site : outside.tab}</h2>
      {origin && <p class="site">{origin.replace(/^https?:\/\//, "")}</p>}
      <p>{outside.nothing}</p>
      {reach === "addable" && <Allow label={isOtherSite ? outside.allowSite : outside.allowPage} />}
      {reach === "needs-icon" && <p>{outside.icon}</p>}
      {reach === "nothing" && <p>{outside.cannot}</p>}
    </section>
  );
}
