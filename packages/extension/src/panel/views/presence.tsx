/** Who is talking now, above the buttons: your words as they are heard, or Exploroo with a way to stop it. */
import { useStore } from "../parts/context.js";
import { SaidWords } from "../parts/said.js";
import { SpeakingWave, Wave } from "../parts/wave.js";
import { liveWords } from "../reading.js";
import { isHandsFree } from "../store.js";
import { WORDS } from "../words.js";

const { presence: say } = WORDS;

function Speaking() {
  const store = useStore();
  return (
    <div class="presence">
      <div class="caption caption-row">
        <p class="note">{isHandsFree(store) ? say.speakingOver : say.speaking}</p>
        <button type="button" class="link" onClick={() => store.host.hush()}>
          {say.skip}
        </button>
      </div>
      <SpeakingWave />
    </div>
  );
}

export function Presence() {
  const store = useStore();
  if (store.saying.value !== undefined) return <Speaking />;
  if (!isHandsFree(store)) return null;
  const words = liveWords(store.model.value, store.capture.value?.remarkId);
  return (
    <div class="presence">
      <div class="caption">
        {words ? (
          <p class="said">
            “<SaidWords text={words} />
            <span class="caret" aria-hidden="true" />
          </p>
        ) : (
          <p class="note">{store.pointing.value ? say.pointing : say.ready}</p>
        )}
      </div>
      <Wave />
    </div>
  );
}
