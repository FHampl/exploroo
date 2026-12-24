/** Long random runs of everything a person, an AI and a tracker can do, checked against what must always hold. */
import { expect, test } from "vitest";
import {
  leftovers,
  lostDrafts,
  lostRemarks,
  missingEvidence,
  strayEvidence,
  unapprovedSends,
  wrongState,
} from "./testing/invariants.js";
import { finish, move } from "./testing/moves.js";
import { World } from "./testing/world.js";

const SEEDS = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89];
const MOVES = 220;

async function run(seed: number): Promise<World> {
  const world = new World(seed);
  await world.hello();
  await world.rig.start();
  for (let count = 0; count < MOVES; count++) {
    await move(world);
    const wrong = [...wrongState(world), ...unapprovedSends(world)];
    if (wrong.length > 0)
      throw new Error(
        `seed ${seed}, move ${count} (${world.trail.slice(-8).join(", ")}): ${wrong.join("; ")}`,
      );
  }
  return world;
}

test.each(SEEDS)(
  "[SEC-4.a] [ISS-5.d] seed %i: nothing is sent without its own approval, and never twice for one",
  async (seed) => {
    const world = await run(seed);
    expect(unapprovedSends(world)).toEqual([]);
    expect(world.deliveries.length).toBeGreaterThan(0);
    expect(world.deliveries.length).toBeLessThanOrEqual(world.approved.length);
  },
);

test.each(SEEDS)(
  "[SPD-3.c] seed %i: no remark and no draft is lost, also when the hub dies at the end",
  async (seed) => {
    const world = await run(seed);
    await world.rig.time.advance(700_000);
    expect(lostRemarks(world)).toEqual([]);
    expect(await lostDrafts(world)).toEqual([]);
  },
);

test.each(SEEDS)(
  "[SPD-3.a] seed %i: no picture outlives its remark, and a tidy end leaves the disk empty",
  async (seed) => {
    const world = await run(seed);
    await world.rig.time.advance(700_000);
    expect(strayEvidence(world)).toEqual([]);
    expect(missingEvidence(world)).toEqual([]);
    await finish(world);
    expect(lostRemarks(world)).toEqual([]);
    expect(unapprovedSends(world)).toEqual([]);
    expect(leftovers(world)).toEqual([]);
  },
);
