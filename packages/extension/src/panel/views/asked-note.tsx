/** Says at the pressed button that a card waits for an answer, and brings that card into view. */
import type { AskMessage } from "@exploroo/protocol";
import { useLayoutEffect } from "preact/hooks";
import { WORDS } from "../words.js";
import { cardOf, settle } from "./ask-card.js";

interface Asked {
  ask: AskMessage | undefined;
  /** What happens after the yes. */
  text: string;
  /** The person pressed for it and has not gone on to read elsewhere, so the card may come to them. */
  mayCome: () => boolean;
}

/** At once and not in a glide: the sheet still moves for the card that has just opened, and would end the glide. */
function show(ask: AskMessage): HTMLElement | null {
  const card = document.getElementById(cardOf(ask));
  const room = card?.closest(".sheet")?.clientHeight ?? 0;
  // One that is taller than the panel is read from its beginning.
  const block = card && card.offsetHeight > room ? "start" : "nearest";
  if (card) settle(card);
  card?.scrollIntoView({ block, behavior: "instant" });
  return card;
}

export function AskedNote({ ask, text, mayCome }: Asked) {
  const id = ask?.id;
  useLayoutEffect(() => {
    if (!ask || !mayCome()) return undefined;
    // After the conversation has followed its own news, or that movement would win.
    const later = requestAnimationFrame(() => show(ask));
    return () => cancelAnimationFrame(later);
  }, [id]);
  return (
    <div>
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
