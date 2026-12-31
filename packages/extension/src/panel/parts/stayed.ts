/** Knows if the person stayed at what they pressed while its answer was looked up. */
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";

const HANDS = ["wheel", "touchmove", "pointerdown", "keydown"] as const;

function isInView(part: HTMLElement, sheet: HTMLElement): boolean {
  const [own, room] = [part.getBoundingClientRect(), sheet.getBoundingClientRect()];
  return own.bottom > room.top && own.top < room.bottom;
}

/**
 * Only the person's own hand can lead them away. What opens above pushes the part down, or out of the sheet, and that
 * is not leaving.
 */
export function useStayed(part: RefObject<HTMLElement>, isPressed: boolean): RefObject<boolean> {
  const stayed = useRef(true);
  useEffect(() => {
    stayed.current = true;
    const sheet = part.current?.closest<HTMLElement>(".sheet");
    if (!isPressed || !sheet) return undefined;
    let hasHand = false;
    const take = () => {
      hasHand = true;
    };
    const look = () => {
      if (hasHand && part.current) stayed.current = isInView(part.current, sheet);
    };
    sheet.addEventListener("scroll", look);
    for (const hand of HANDS) sheet.addEventListener(hand, take, { passive: true });
    return () => {
      sheet.removeEventListener("scroll", look);
      for (const hand of HANDS) sheet.removeEventListener(hand, take);
    };
  }, [isPressed]);
  return stayed;
}
