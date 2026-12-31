/** Says at the pressed button that a card waits for an answer, and brings that card into view. */
import type { AskMessage } from "@exploroo/protocol";
import { useLayoutEffect, useRef } from "preact/hooks";
import { WORDS } from "../words.js";
import { cardOf } from "./ask-card.js";

interface Asked {
  ask: AskMessage | undefined;
  /** What happens after the yes. */
  text: string;
  /** The person's own press led to it, so the card may come to them. */
  isPressed: boolean;
}

/** At once and not in a glide: the sheet still moves for the card that has just opened, and would end the glide. */
function show(ask: AskMessage): HTMLElement | null {
  const card = document.getElementById(cardOf(ask));
  const room = card?.closest(".sheet")?.clientHeight ?? 0;
  // One that is taller than the panel is read from its beginning.
  const block = card && card.offsetHeight > room ? "start" : "nearest";
  card?.scrollIntoView({ block, behavior: "instant" });
  return card;
}

/** Somebody who has gone on to read elsewhere is not pulled away. */
function isInView(note: HTMLElement): boolean {
  const { top, bottom } = note.getBoundingClientRect();
  const sheet = note.closest(".sheet")?.getBoundingClientRect();
  return sheet !== undefined && bottom > sheet.top && top < sheet.bottom;
}

export function AskedNote({ ask, text, isPressed }: Asked) {
  const note = useRef<HTMLDivElement>(null);
  const id = ask?.id;
  useLayoutEffect(() => {
    if (!ask || !isPressed || !note.current || !isInView(note.current)) return undefined;
    // After the conversation has followed its own news, or that movement would win.
    const later = requestAnimationFrame(() => show(ask));
    return () => cancelAnimationFrame(later);
  }, [id]);
  return (
    <div ref={note}>
      <p class="outcome">{text}</p>
      {ask && (
        <button
          type="button"
          class="link"
          aria-label={WORDS.ask.shows(ask.title)}
          onClick={() => show(ask)?.focus({ preventScroll: true })}
        >
          {WORDS.ask.show}
        </button>
      )}
    </div>
  );
}
