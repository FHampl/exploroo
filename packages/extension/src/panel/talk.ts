/** Hold to talk about one thing, or tap to turn listening on and again to turn it off (TLK-7.a). */
import { canCapture, isListening, openQuestion, type Store } from "./store.js";
import { WORDS } from "./words.js";

/** A press shorter than this is a tap. Nobody says a remark in it. */
const TAP_MS = 350;

/** A spoken remark answers the open question. It never corrects a draft by itself: the AI hears which one is meant. */
async function open(store: Store): Promise<void> {
  store.notice.value = "";
  const question = openQuestion(store);
  const result = await store.host.startTalking(question && { kind: "ask", id: question.id });
  if (result !== "microphone-refused") return;
  store.press.at = undefined;
  store.isLatched.value = false;
  store.notice.value = WORDS.input.microphone;
}

function close(store: Store, how: "send" | "throw-away"): void {
  store.press.at = undefined;
  store.isLatched.value = false;
  store.host.stopTalking(how);
}

const isOpen = (store: Store) => isListening(store) || store.isLatched.value;

function keepOn(store: Store): void {
  store.isLatched.value = true;
  store.host.keepListening();
}

export function pressTalk(store: Store, now: number): void {
  if (isOpen(store)) {
    close(store, "send");
    return;
  }
  if (!canCapture(store) || store.press.at !== undefined) return;
  store.press.at = now;
  void open(store);
}

export function releaseTalk(store: Store, now: number): void {
  const pressedAt = store.press.at;
  if (pressedAt === undefined) return;
  store.press.at = undefined;
  if (now - pressedAt >= TAP_MS) close(store, "send");
  else keepOn(store);
}

/** A click without a pointer or a key, as a screen reader or a switch makes it. */
export function toggleTalk(store: Store): void {
  if (isOpen(store)) {
    close(store, "send");
    return;
  }
  if (!canCapture(store)) return;
  void open(store);
  keepOn(store);
}

export function throwAwayTalk(store: Store): void {
  if (isOpen(store) || store.press.at !== undefined) close(store, "throw-away");
}
