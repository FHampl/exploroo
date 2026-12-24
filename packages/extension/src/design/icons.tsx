/** Small line drawings that stand beside a word, never instead of one. */
interface Line {
  box: string;
  width: number;
  height: number;
  weight: number;
  path: string;
}

const LINES = {
  tick: {
    box: "0 0 20 18",
    width: 20,
    height: 18,
    weight: 2,
    path: "M2.5 10c1.6 1.3 3 3 4.2 5C9 9.500 12.500 5.500 17.500 2.500",
  },
  mic: {
    box: "0 0 24 24",
    width: 18,
    height: 18,
    weight: 1.8,
    path: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3",
  },
  aloud: {
    box: "0 0 24 24",
    width: 15,
    height: 15,
    weight: 1.8,
    path: "M4 9.500v5h3.500l4.500 4v-13l-4.500 4zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11",
  },
  point: {
    box: "0 0 16 22",
    width: 15,
    height: 21,
    weight: 1.4,
    path: "M1 1v16l4.500-4 3 7 3-1.300-3-6.800H15z",
  },
  cross: {
    box: "0 0 16 16",
    width: 12,
    height: 12,
    weight: 1.8,
    path: "M3 3c3 3.200 6.500 6.800 10 10M13 3C9.800 6 6.200 9.600 3 13",
  },
  heard: {
    box: "0 0 330 36",
    width: 330,
    height: 36,
    weight: 1.6,
    path: "M2 18h18c4 0 4-9 8-9s4 16 8 16 4-22 8-22 4 26 8 26 4-18 8-18 4 12 8 12 4-7 8-7 4 5 8 5 4-12 8-12 4 20 8 20 4-15 8-15 4 9 8 9 4-4 8-4 4-10 8-10 4 14 8 14 4-8 8-8 4 6 8 6 4-3 8-3h12M186.500 18a1 1 0 1 0 2 0a1 1 0 1 0-2 0",
  },
  quiet: { box: "0 0 330 36", width: 330, height: 36, weight: 1.6, path: "M2 18c60-1 124 1 186 0" },
} satisfies Record<string, Line>;

export function Drawing({ of }: { of: keyof typeof LINES }) {
  const line = LINES[of];
  return (
    <svg
      class="stroke"
      viewBox={line.box}
      width={line.width}
      height={line.height}
      stroke-width={line.weight}
      style={{ maxWidth: "100%" }}
      aria-hidden="true"
    >
      <path d={line.path} />
    </svg>
  );
}
