/** Recorded, synthetic speech for the tests: as a microphone that the browser believes, and as the messages of a surface. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { mkdir, symlink } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Home } from "./home.js";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
/** Holds the voice pack, installed once by hand. It is too large for the repository. */
const PACKS = process.env.EXPLOROO_PACKS ?? here("../../spikes/voice/models/installed");
export const HAS_VOICE = existsSync(join(PACKS, "parakeet-v3", "pack.json"));

const RATE = 16_000;
const HEAD = 44;
/** Quiet before the words, because the microphone opens while the file already plays. */
const QUIET_SECONDS = 0.5;

/** The home uses the pack without copying it. Removing the home removes only the link. */
export async function linkVoice(home: Home): Promise<void> {
  await mkdir(join(home.folder, "data"), { recursive: true });
  await symlink(PACKS, join(home.folder, "data", "packs"));
}

/** The samples of a clip by its name, or of a recording by its path. A recorder may put more before them. */
function clip(id: string): Buffer {
  const bytes = readFileSync(isAbsolute(id) ? id : here(`../../packages/hub/src/speech/testing/${id}.wav`));
  return bytes.subarray(bytes.indexOf("data") + 8);
}

/** A wave file of 16 kHz mono 16-bit samples. */
function wav(sound: Buffer): Buffer {
  const head = Buffer.alloc(HEAD);
  head.write("RIFF", 0);
  head.writeUInt32LE(HEAD - 8 + sound.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(sound.length, 40);
  return Buffer.concat([head, sound]);
}

export const quietWav = (seconds: number) => wav(Buffer.alloc(RATE * seconds * 2));

/** The arguments that make the browser hear these clips, with a pause between two of them. */
export function microphone(file: string, ...ids: string[]): string[] {
  const quiet = Buffer.alloc(RATE * QUIET_SECONDS * 2);
  const sound = Buffer.concat(ids.flatMap((id) => [quiet, clip(id)]));
  writeFileSync(file, wav(sound));
  return [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    `--use-file-for-fake-audio-capture=${file}%noloop`,
    "--disable-features=AudioServiceOutOfProcess",
  ];
}

const PIECE = RATE * 0.2;

/** The samples of a clip as a surface sends them, a fifth of a second at a time, and quiet at the end. */
export function piecesOf(id: string): string[] {
  const sound = Buffer.concat([clip(id), Buffer.alloc(PIECE * 2)]);
  const count = Math.ceil(sound.length / (PIECE * 2));
  return Array.from({ length: count }, (_, at) =>
    sound.subarray(at * PIECE * 2, (at + 1) * PIECE * 2).toString("base64"),
  );
}
