/** One remark follows another while the microphone stays open: what the next one takes over, and what ends the last. */
import type { Desk } from "./marks.js";
import type { KeptCapture } from "./memory.js";

/** The microphone's own name for what it records. */
export const micOf = ({ key, mic }: KeptCapture) => mic ?? key;

/** Begins at this moment with no marks of its own, on the same recording. */
export function followingOn(before: KeptCapture, startedAt: number): KeptCapture {
  const since = before.since ?? before.startedAt;
  return {
    mode: "voice",
    phase: "open",
    key: crypto.randomUUID(),
    startedAt,
    marks: [],
    spots: [],
    hearing: before.hearing,
    handsFree: true,
    mic: micOf(before),
    since,
  };
}

/** Ends a remark that the next one has already taken over from. */
export async function endBehind(desk: Desk, { key, spots }: KeptCapture, at: number): Promise<void> {
  const { memory, hub, album, camera, catchUp } = desk;
  const tabId = spots.at(-1)?.tabId ?? memory.now.session?.currentTab;
  // A map or a list can load without a trace in the page, so each remark gets a picture of its own (CTX-3.c).
  if (tabId !== undefined) album.add(key, camera.shoot(tabId));
  camera.next();
  await catchUp();
  hub.send({ type: "remark", id: key, phase: "end", at });
}
