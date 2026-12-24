/** `exploroo doctor`: one line for each thing Exploroo needs, and under it how to fix what is not right. */
import type { Health } from "@exploroo/core";
import { checkAi, checkBrowsers, checkDestination, checkDisk, checkHub, checkSettings } from "./checks.js";
import type { Around } from "./surroundings.js";
import { VERSION } from "./version.js";

interface Row {
  name: string;
  look: Promise<Health>;
  /** Exploroo works without it. */
  isExtra?: boolean;
}

const COLUMN = 13;
const INDENT = " ".repeat(6 + COLUMN);

function lineOf({ name, isExtra }: Row, { ready, says, fix }: Health): string {
  const word = ready ? "ok" : isExtra ? "note" : "FIX";
  const line = `${word.padEnd(6)}${name.padEnd(COLUMN)}${says}`;
  return fix ? `${line}\n${INDENT}${fix}` : line;
}

export async function doctor(around: Around, profile?: string): Promise<number> {
  const { terminal, settings, speech } = around;
  const { ai, ais, destination, destinations, speech: spoken } = settings.book.current;
  const rows: Row[] = [
    { name: "Settings", look: checkSettings(around) },
    { name: "Browser", look: checkBrowsers(around, profile) },
    { name: "Start", look: checkHub(around) },
    { name: "AI", look: checkAi(around) },
    { name: "Destination", look: checkDestination(around) },
    { name: "Voice", look: speech.packs.health(spoken.language), isExtra: true },
    { name: "Disk", look: checkDisk(around) },
  ];
  terminal.say(
    `Exploroo ${VERSION}, with ${ais[ai]?.label ?? ai} and ${destinations[destination]?.label ?? destination}\n`,
  );
  let broken = 0;
  for (const row of rows) {
    const health = await row.look;
    if (!health.ready && !row.isExtra) broken++;
    terminal.say(lineOf(row, health));
  }
  const ending = broken === 1 ? "One thing to fix." : `${broken} things to fix.`;
  terminal.say(`\n${broken === 0 ? "Exploroo is ready." : ending}`);
  return broken === 0 ? 0 : 1;
}
