/** The quiet last line: what runs, and how much is on disk and why. */
import type { Overview } from "@exploroo/protocol";
import { useStore } from "../parts/context.js";
import { megabytes } from "../safe.js";
import { WORDS } from "../words.js";

export function DiskLine({ disk, isOn }: { disk: Overview["disk"]; isOn: boolean }) {
  const waiting = useStore().drafts.value.length;
  const used = megabytes(disk.usedBytes);
  const kept = used === "0" ? WORDS.disk.empty : WORDS.disk.kept(used, waiting);
  return (
    <p class="fact disk">
      {isOn ? WORDS.disk.on(used, megabytes(disk.capBytes), waiting) : `${WORDS.disk.idle} · ${kept}`}
    </p>
  );
}
