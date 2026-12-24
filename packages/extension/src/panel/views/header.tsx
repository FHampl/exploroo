/** The top of the sheet: the logo, the state in shape and word, and where the session is. */
import type { StateName } from "@exploroo/protocol";
import { Logo } from "../../design/logo.js";
import { StateSign } from "../../design/signs.js";
import { useStore } from "../parts/context.js";
import { isListening, type Store } from "../store.js";
import { WORDS } from "../words.js";

function presentState(store: Store): { state: StateName; word: string } {
  const status = store.status.value;
  if (status === "connecting") return { state: "off", word: WORDS.connecting };
  if (status !== "connected") return { state: "off", word: WORDS.notConnected };
  const state = isListening(store) ? "listening" : (store.model.value.state?.state ?? "off");
  return { state, word: WORDS.state[state] };
}

function whereOf(store: Store): { site: string; title: string } {
  // The title of a page outside the session is not ours to show beside the session's site.
  const place = store.isOutside.value ? undefined : store.page.value?.place;
  const origin = store.model.value.state?.overview.origin ?? place?.origin ?? "";
  return { site: origin.replace(/^https?:\/\//, ""), title: place?.title ?? "" };
}

/** The site on one line, the page and the steps on the next, so neither is cut short by the other. */
function Where({ steps }: { steps: number }) {
  const { site, title } = whereOf(useStore());
  return (
    <div class="fact where-facts">
      <p class="where-line">{site}</p>
      <p class="where-line">
        {title && `${title} · `}
        {WORDS.bar.steps(steps)}
      </p>
    </div>
  );
}

export function Header() {
  const store = useStore();
  const { state } = store.model.value;
  const isOn = state !== undefined && state.state !== "off";
  return (
    <header class="top">
      <div class="top-row">
        <h1 class="top-logo">
          <Logo />
        </h1>
        <StateSign {...presentState(store)} waiting={Math.min(store.drafts.value.length, 5)} />
      </div>
      {isOn && (
        <div class="where">
          <Where steps={state.steps} />
          {!isListening(store) && store.screen.value === "session" && (
            <nav class="where-actions">
              <button type="button" class="link" onClick={() => (store.screen.value = "settings")}>
                {WORDS.bar.settings}
              </button>
              <button type="button" class="link" onClick={() => store.host.stopSession()}>
                {WORDS.bar.stop}
              </button>
            </nav>
          )}
        </div>
      )}
    </header>
  );
}
