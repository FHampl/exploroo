/** Shown over a page that is not in the session: nothing is captured here, and one button changes that. */
import { addSite } from "../actions.js";
import { useStore } from "../parts/context.js";
import { canAct } from "../store.js";
import { WORDS } from "../words.js";

const { outside } = WORDS;

export function Outside() {
  const store = useStore();
  const site = store.page.value?.place.origin.replace(/^https?:\/\//, "");
  return (
    <section class="notice flow">
      <h2 class="notice-title">{outside.title}</h2>
      {site && <p class="site">{site}</p>}
      <p>{outside.nothing}</p>
      <div class="buttons">
        <button
          type="button"
          class="side"
          disabled={!canAct(store) || store.isStarting.value}
          onClick={() => addSite(store)}
        >
          {outside.add}
        </button>
      </div>
    </section>
  );
}
