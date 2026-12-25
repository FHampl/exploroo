/** The one button to talk with. It is a switch: on with one press, off with the next. */
import { useSignal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { Drawing } from "../../design/icons.js";
import type { Capture } from "../link.js";
import { useStore } from "../parts/context.js";
import { canCapture, isHandsFree, isListening } from "../store.js";
import { toggleTalk } from "../talk.js";
import { WORDS } from "../words.js";

const { input: say } = WORDS;
/** A key held down on a button clicks it again and again, which here would flicker the microphone. */
const ignoreRepeat = (event: KeyboardEvent) => event.repeat && event.preventDefault();

export function TalkButton() {
  const store = useStore();
  const isOpen = isListening(store);
  return (
    <button
      type="button"
      class="talk"
      aria-pressed={isOpen}
      disabled={!isOpen && !canCapture(store)}
      onClick={() => toggleTalk(store)}
      onKeyDown={ignoreRepeat}
    >
      <Drawing of="mic" />
      {isOpen ? (isHandsFree(store) ? say.stop : say.listening) : say.start}
    </button>
  );
}

function clock(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** How long the microphone has been open, and what sends or drops the remark. */
export function TalkTimer({ capture }: { capture: Capture }) {
  const store = useStore();
  const now = useSignal(Date.now());
  useEffect(() => {
    const tick = setInterval(() => {
      now.value = Date.now();
    }, 500);
    return () => clearInterval(tick);
  }, [now]);
  return (
    <>
      <span class="timer">{clock(now.value - capture.startedAt)}</span>
      {!isHandsFree(store) && <span class="release">{say.release}</span>}
    </>
  );
}
