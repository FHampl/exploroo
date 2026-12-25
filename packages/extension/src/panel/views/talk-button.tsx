/** The one button to talk with: by pointer, by Space or Enter, or by a single click of assistive technology. */
import { useSignal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { Drawing } from "../../design/icons.js";
import type { Capture } from "../link.js";
import { useStore } from "../parts/context.js";
import { canCapture, isHandsFree, isListening } from "../store.js";
import { pressTalk, releaseTalk, throwAwayTalk, toggleTalk } from "../talk.js";
import { WORDS } from "../words.js";

const { input: say } = WORDS;
const isTalkKey = (event: KeyboardEvent) => event.key === " " || event.key === "Enter";

export function TalkButton() {
  const store = useStore();
  const isOpen = isListening(store);
  const now = () => performance.now();
  const onKeyDown = (event: KeyboardEvent) => {
    if (!isTalkKey(event)) return;
    event.preventDefault();
    if (!event.repeat) pressTalk(store, now());
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (!isTalkKey(event)) return;
    event.preventDefault();
    releaseTalk(store, now());
  };
  return (
    <button
      type="button"
      class="talk"
      aria-pressed={isOpen}
      disabled={!isOpen && !canCapture(store)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pressTalk(store, now());
      }}
      onPointerUp={() => releaseTalk(store, now())}
      onPointerCancel={() => releaseTalk(store, now())}
      onKeyDown={onKeyDown}
      onKeyUp={onKeyUp}
      onBlur={() => releaseTalk(store, now())}
      onClick={(event) => event.detail === 0 && toggleTalk(store)}
      onContextMenu={(event) => event.preventDefault()}
    >
      <Drawing of="mic" />
      {isOpen ? (isHandsFree(store) ? say.stop : say.listening) : say.hold}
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
      {!capture.handsFree && <span class="release">{store.isLatched.value ? say.press : say.release}</span>}
      {store.isLatched.value && !capture.handsFree && (
        <button type="button" class="link" onClick={() => throwAwayTalk(store)}>
          {say.clear}
        </button>
      )}
    </>
  );
}
