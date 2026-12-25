/** Keeps the newest part of the conversation in view, unless the person has scrolled back to read. */
import { type ReadonlySignal, useSignal } from "@preact/signals";
import type { RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";

/** Closer than this to the newest part counts as being there. */
const NEAR_PX = 48;
const LEAD_PX = 12;

const sheetOf = (part: HTMLElement | null) => part?.closest<HTMLElement>(".sheet") ?? undefined;
const wantsStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Its top at the top of the sheet, or the end of the sheet when it is short. */
function placeOf(part: HTMLElement, sheet: HTMLElement): number {
  const top = part.getBoundingClientRect().top - sheet.getBoundingClientRect().top + sheet.scrollTop;
  return Math.max(0, Math.min(top - LEAD_PX, sheet.scrollHeight - sheet.clientHeight));
}

export interface Following {
  /** Something is new below or above what the person reads. */
  isBehind: ReadonlySignal<boolean>;
  catchUp(): void;
}

/** `news` changes with everything worth following. */
export function useFollowing(target: RefObject<HTMLElement>, news: string): Following {
  const now = useRef(target);
  now.current = target;
  const isBehind = useSignal(false);
  const isAway = useRef(false);
  /** Set while the sheet moves by itself. */
  const isMoving = useRef(false);

  const catchUp = () => {
    const part = now.current.current;
    const sheet = sheetOf(part);
    isAway.current = false;
    isBehind.value = false;
    if (!part || !sheet) return;
    const top = placeOf(part, sheet);
    const way = Math.abs(sheet.scrollTop - top);
    if (way < 1) return;
    isMoving.current = true;
    // An answer that grows line by line would push what is below it down, and a glide would pull it up again, each time.
    const isAtOnce = way <= NEAR_PX || wantsStill();
    sheet.scrollTo({ top, behavior: isAtOnce ? "instant" : "smooth" });
  };

  useEffect(() => {
    const sheet = sheetOf(now.current.current);
    if (!sheet) return undefined;
    const look = () => {
      const part = now.current.current;
      if (isMoving.current || !part) return;
      isAway.current = Math.abs(sheet.scrollTop - placeOf(part, sheet)) > NEAR_PX;
      if (!isAway.current) isBehind.value = false;
    };
    const settle = () => {
      isMoving.current = false;
      look();
    };
    // The person's own hand always wins over a movement that is still going on.
    const take = () => {
      isMoving.current = false;
    };
    const own = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    sheet.addEventListener("scroll", look);
    sheet.addEventListener("scrollend", settle);
    for (const name of own) sheet.addEventListener(name, take, { passive: true });
    return () => {
      sheet.removeEventListener("scroll", look);
      sheet.removeEventListener("scrollend", settle);
      for (const name of own) sheet.removeEventListener(name, take);
    };
  }, [isBehind]);

  // Moves only for news, not for every drawing.
  useLayoutEffect(() => {
    if (isAway.current) isBehind.value = true;
    else catchUp();
  }, [news]);

  return { isBehind, catchUp };
}
