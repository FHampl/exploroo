/** Proves that nothing a person cannot see survives in text, and that what they can see stays as it is. */
import { expect, test } from "vitest";
import { visibleOnly } from "./text.js";

/** Bytes as variation selectors: they draw nothing and survive most cleaning. */
const hide = (secret: string) =>
  [...new TextEncoder().encode(secret)]
    .map((byte) => String.fromCodePoint(byte < 16 ? 0xfe00 + byte : 0xe0100 + byte - 16))
    .join("");

test("[SEC-4.b] [SEC-6.a] text that draws nothing is removed: selectors, fillers, direction and control characters", () => {
  expect(visibleOnly(`The total shows 120.00.${hide("card 4111-1111-1111-1111")}`)).toBe(
    "The total shows 120.00.",
  );
  const unseen = [
    "\u3164",
    "\u115f",
    "\u1160",
    "\u034f",
    "\u200b",
    "\u2060",
    "\ufeff",
    "\u{e0041}",
    "\u00ad",
  ];
  for (const one of unseen) expect(visibleOnly(`a${one}b`)).toBe("ab");
  for (const turn of ["\u202e", "\u202a", "\u2066", "\u2069", "\u200f", "\u061c"]) {
    expect(visibleOnly(`Fix ${turn}txt.exe`)).toBe("Fix txt.exe");
  }
  expect(visibleOnly("a\u0000b\u0007c\u001bd\u007fe")).toBe("abcde");
  expect(visibleOnly("a\ud800b")).toBe("ab");
  // Spaces of other widths could carry a message of their own. All become the plain one.
  expect(visibleOnly("a\u00a0b\u2003c\u3000d\u2800e")).toBe("a b c d e");
  expect(visibleOnly("one\u2028two\r\nthree\u0085four")).toBe("one\ntwo\nthree\nfour");
});

test("[SEC-4.b] what a person can see stays: line breaks, Czech, other scripts and ordinary emoji", () => {
  const czech = "Příliš žluťoučký kůň úpěl ďábelské ódy.\n\tDruhý řádek: „uvozovky“ – a 10 %.";
  expect(visibleOnly(czech)).toBe(czech);
  expect(visibleOnly("Pr\u030ci\u0301lis\u030c")).toBe("Pr\u030ci\u0301lis\u030c");
  const emoji = "Done ✅ ❤️ 👍🏽 👨‍👩‍👧 🇨🇿 日本語 العربية";
  expect(visibleOnly(emoji)).toBe(emoji);
  // A selector or a joiner that belongs to no emoji is not kept.
  expect(visibleOnly("a\ufe0fb\u200dc")).toBe("abc");
});
