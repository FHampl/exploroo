/** The drawn shapes as plain numbers and paths, for the panel and for the layer in the page, which has no preact. */

/** Four tally strokes and the fifth that crosses them, in a box 29 wide and 18 high. */
export const TALLY = [
  "M4 2.5c.6 4.6.2 9-.4 13",
  "M11 2c.8 4.8.4 9.4-.2 13.6",
  "M18 2.8c.5 4.4.4 8.6-.3 12.7",
  "M25 2.2c.7 4.7.3 9.2-.3 13.4",
  "M.5 14.5C9 11 18 7.5 28 4",
] as const;

export const TALLY_HEIGHT = 18;

/** How wide a group of one to five strokes is. */
export const tallyWidth = (strokes: number) => (strokes >= 4 ? 29 : strokes * 7 + 5);

/** The three dots of thinking, in a box 22 wide and 10 high. */
export const DOTS = [
  { cx: 3.5, cy: 5, r: 2.1 },
  { cx: 11, cy: 5.5, r: 2.5 },
  { cx: 18.5, cy: 4.6, r: 2 },
] as const;
