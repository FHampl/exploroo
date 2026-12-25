/** One press puts a test issue on the desk, to see that the tracker takes issues before a real one is written. */
import { testDestination } from "../actions.js";
import { useStore } from "../parts/context.js";
import { canAct, TEST_ISSUE } from "../store.js";
import { WORDS } from "../words.js";

const { test: say } = WORDS.settings;

export function TestIssue({ isMain = false }: { isMain?: boolean }) {
  const store = useStore();
  const isBusy = store.busy.value.has(TEST_ISSUE);
  return (
    <div>
      <button
        type="button"
        class={isMain ? "main" : "link"}
        disabled={isBusy || !canAct(store)}
        onClick={() => testDestination(store)}
      >
        {say.again}
      </button>
      {isMain && <p class="note">{say.note}</p>}
    </div>
  );
}
