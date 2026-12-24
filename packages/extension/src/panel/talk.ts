/** Push to talk: hold and release, or tap once to start and once to send. The microphone never stays open by accident. */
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
  if (now - pressedAt < TAP_MS) store.isLatched.value = true;
  else close(store, "send");
}

/** A click without a pointer or a key, as a screen reader or a switch makes it. */
export function toggleTalk(store: Store): void {
  if (isOpen(store)) {
    close(store, "send");
    return;
  }
  if (!canCapture(store)) return;
  store.isLatched.value = true;
  void open(store);
}

export function throwAwayTalk(store: Store): void {
  if (isOpen(store) || store.press.at !== undefined) close(store, "throw-away");
}
