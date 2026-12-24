/** The key that is held to talk when the focus is in the page, and why it is this one. */

export interface TalkKey {
  /** The place on the keyboard, not the letter, so it is the same key in every layout. */
  code: string;
  alt: boolean;
  ctrl: boolean;
  shift: boolean;
  meta: boolean;
}

/**
 * Alt+T, on a Mac Option+T. T for talk, held with one hand while the other points.
 *
 * - Chrome and Edge: Ctrl or Command with a letter is taken, Alt+D, E and F are taken on Windows. Alt+T is free.
 * - macOS: uses Command, Control and the function keys. Option+T only types a dagger, which the page never gets.
 * - Windows: Alt+Space, Alt+Tab, Alt+Esc and Alt+F4 are taken. AltGr arrives as Ctrl+Alt and does not match.
 * - Screen readers: VoiceOver uses Control+Option, NVDA and JAWS use Insert or Caps Lock, Narrator uses Caps Lock.
 * - An app's own `accesskey="t"` loses while a session is on, and works again when it is off.
 */
export const TALK_KEY: TalkKey = { code: "KeyT", alt: true, ctrl: false, shift: false, meta: false };

type Pressed = Pick<KeyboardEvent, "code" | "altKey" | "ctrlKey" | "shiftKey" | "metaKey">;

export function isTalkKey(event: Pressed, key: TalkKey = TALK_KEY): boolean {
  return (
    event.code === key.code &&
    event.altKey === key.alt &&
    event.ctrlKey === key.ctrl &&
    event.shiftKey === key.shift &&
    event.metaKey === key.meta
  );
}

/** Either part of the combination going up ends the hold, in whichever order the fingers leave. */
export function endsTalkKey(event: Pick<KeyboardEvent, "code" | "key">, key: TalkKey = TALK_KEY): boolean {
  return event.code === key.code || (key.alt && event.key === "Alt");
}
