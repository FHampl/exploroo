/** A recorded remark through the real relay, hub and speech process, up to the draft. Skipped where no pack is installed. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, symlink } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type Box, buildPrograms, openBox, SAMPLE } from "../runtime/testing/hub-box.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const FOLDER = process.env.EXPLOROO_TEST_PACKS ?? here("../../../../spikes/voice/models/installed");
const AGENT = here("../runtime/testing/scripted-agent.mjs");
const PIECE = 3200;

describe.skipIf(!existsSync(join(FOLDER, "parakeet-v3", "pack.json")))("with a real pack", () => {
  let programs: Awaited<ReturnType<typeof buildPrograms>>;
  let box: Box;
  beforeAll(async () => {
    programs = await buildPrograms();
    box = await openBox(programs.folder);
    // A throwaway home borrows the installed pack.
    await mkdir(join(box.home, "data"), { mode: 0o700 });
    await symlink(FOLDER, join(box.home, "data", "packs"));
  }, 60_000);
  afterAll(async () => {
    await box.remove();
    await programs.remove();
  });

  test("[TLK-3.a] [TLK-3.d] spoken words become a draft, and no sound is kept or sent on", async () => {
    const said = "This total does not match the quote.";
    const { origin } = SAMPLE.place;
    const scripted = { via: "agent", label: "Scripted", command: process.execPath, args: [AGENT] };
    await box.settings({ ai: "scripted", ais: { scripted }, sites: [{ origin }] });
    const browser = await box.relay();
    const { place, view } = SAMPLE;
    const { surface } = SAMPLE.hello;
    const abilities = { ...surface.abilities, microphone: true };
    browser.say({ ...SAMPLE.hello, surface: { ...surface, abilities } });
    const states = () => JSON.stringify(browser.heard.filter(({ type }) => type === "state"));
    await vi.waitFor(() => expect(states()).toContain("Voice is ready"), 20_000);
    // The model takes up to 2 GB, so it waits for a session. A process started by now would show itself.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const hub = await box.hub();
    const listeners = () =>
      execFileSync("ps", ["-axo", "ppid=,command="], { encoding: "utf8" })
        .split("\n")
        .filter((line) => Number.parseInt(line, 10) === hub && line.includes("speech.js parakeet"));
    expect(listeners()).toEqual([]);
    browser.say({ type: "session", action: "start", place, view });
    await vi.waitFor(() => expect(listeners()).toHaveLength(1), 10_000);
    const at = Date.now();
    const remark = { type: "remark", id: "r1" };
    browser.say({ ...remark, phase: "begin", mode: "voice", at, place, view });
    const sound = readFileSync(here("./testing/total-american.wav")).subarray(44);
    const pieces: string[] = [];
    for (let from = 0; from < sound.length; from += PIECE) {
      pieces.push(sound.subarray(from, from + PIECE).toString("base64"));
    }
    for (const [sequence, samples] of pieces.entries()) {
      browser.say({ ...remark, phase: "audio", sequence, samples });
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    browser.say({ ...remark, phase: "end", at: at + 2000 });
    const draft = () => browser.heard.find((message) => message.type === "draft");
    await vi.waitFor(
      async () => expect(draft(), JSON.stringify([browser.heard.at(-1), await box.events()])).toBeDefined(),
      30_000,
    );
    expect(JSON.stringify(draft())).toContain(said);
    const loud = pieces[Math.floor(pieces.length / 2)] ?? "";
    const spoken = JSON.stringify([browser.heard, await box.events()]);
    expect(spoken).not.toContain(loud.slice(0, 200));
    expect(JSON.stringify(await box.events())).not.toContain("quote");
    await browser.leave();
  }, 60_000);
});
