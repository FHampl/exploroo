/** Brings one file of a pack: goes on where it stopped, and keeps it only when its checksum is right. */
import {
  appendBytes,
  codeOf,
  createOutbound,
  fileSize,
  hostOf,
  moveFile,
  type Outbound,
  Refusal,
  remove,
  sha256Of,
} from "../platform/index.js";
import type { PackFile } from "./pack-list.js";

/** Hugging Face sends large files from here, from another host in each region. */
const DELIVERS = /\.hf\.co$/;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const MOST_HOPS = 5;
const SILENT_MS = 30_000;
/** How often a broken line is picked up again without any progress in between. */
const MOST_FAILURES = 4;
const PAUSE_MS = 1000;
const AGAIN = "Try again. The download goes on where it stopped.";

export interface Download {
  file: PackFile;
  path: string;
  /** Called with all bytes of this file that are here. */
  onBytes(here: number): void;
  pauseMs?: number;
}

/** One request with its own allow-list: the pack's host, and the delivery host it names. */
async function ask({ address, bytes }: PackFile, from: number): Promise<Response> {
  const hosts = new Set([hostOf(address)]);
  const outbound: Outbound = createOutbound(() => [...hosts], {
    maxBytes: bytes + 1_000_000,
    silentForMs: SILENT_MS,
    answerWithinMs: SILENT_MS,
  });
  const headers = { "accept-encoding": "identity", ...(from > 0 ? { range: `bytes=${from}-` } : {}) };
  let next = address;
  for (let hop = 0; hop < MOST_HOPS; hop++) {
    const response = await outbound(next, { headers, redirect: "manual" });
    const location = response.headers.get("location");
    if (!REDIRECTS.has(response.status) || !location) return response;
    void response.body?.cancel();
    const target = new URL(location, next);
    if (DELIVERS.test(target.hostname)) hosts.add(target.host);
    next = target.href;
  }
  throw new Refusal("The download service redirected too many times.", AGAIN);
}

/** Does the answer go on exactly where the file stops? */
const goesOn = (response: Response, from: number) =>
  response.status === 206 && response.headers.get("content-range")?.startsWith(`bytes ${from}-`) === true;

async function fetchRest({ file, onBytes }: Download, part: string): Promise<void> {
  let from = await fileSize(part);
  if (from === file.bytes) return;
  if (from > file.bytes) {
    await remove(part);
    from = 0;
  }
  const response = await ask(file, from);
  if (!response.ok || !response.body) {
    void response.body?.cancel();
    throw new Refusal(`The download service answered ${response.status}.`, AGAIN);
  }
  if (from > 0 && !goesOn(response, from)) {
    await remove(part);
    from = 0;
  }
  const kept = await appendBytes(part);
  try {
    let here = from;
    for await (const piece of response.body) {
      here += piece.byteLength;
      if (here > file.bytes) throw new Refusal("The download service sent another file.", AGAIN);
      await kept.add(piece);
      onBytes(here);
    }
  } finally {
    await kept.close();
  }
}

/** A full disk or a refused address does not get better by asking again. */
const isLineTrouble = (error: unknown) =>
  !(error instanceof Refusal && error.fix !== AGAIN) &&
  !/^(ENOSPC|EDQUOT|EACCES|EPERM|EROFS)$/.test(codeOf(error) ?? "");

const noLine = () => new Refusal("The voice pack could not be downloaded. Check your connection.", AGAIN);

/** Resolves with what broke the line, if anything did. */
async function tryRest(download: Download, part: string): Promise<unknown> {
  try {
    await fetchRest(download, part);
    return undefined;
  } catch (error) {
    if (isLineTrouble(error)) return error;
    throw error;
  }
}

async function fetchWhole(download: Download, part: string): Promise<void> {
  const { file, pauseMs = PAUSE_MS } = download;
  let failures = 0;
  let here = await fileSize(part);
  while (here !== file.bytes) {
    const before = here;
    const trouble = await tryRest(download, part);
    here = await fileSize(part);
    if (here === file.bytes) return;
    failures = here > before ? 1 : failures + 1;
    if (failures >= MOST_FAILURES) throw trouble instanceof Refusal ? trouble : noLine();
    await new Promise((resolve) => setTimeout(resolve, pauseMs * failures));
  }
}

export async function downloadFile(download: Download): Promise<void> {
  const { file, path, onBytes } = download;
  if ((await fileSize(path)) === file.bytes && (await sha256Of(path)) === file.sha256) {
    return onBytes(file.bytes);
  }
  const part = `${path}.part`;
  await fetchWhole(download, part);
  if ((await sha256Of(part)) !== file.sha256) {
    await remove(part);
    throw new Refusal(
      `${file.name} arrived damaged and was deleted.`,
      "Try again. Only this file is downloaded anew.",
    );
  }
  await moveFile(part, path);
  onBytes(file.bytes);
}
