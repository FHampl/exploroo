/** The hidden document: the only place with a microphone, and where the natural voice plays. It outlives a stopped worker, so a remark can go on. */
import { type FromMic, MIC_PORT, type ToMic } from "./mic-line.js";
import { OwnVoice } from "./own-voice.js";
import { Player } from "./player.js";
import { prepare, type Recording, record } from "./recorder.js";
import { isHeard, loudness, silence, toBase64, toInt16 } from "./samples.js";

type Audio = Extract<FromMic, { type: "audio" }>;

interface Take {
  key: string;
  sequence: number;
  /** Pieces the worker has not confirmed. A stopped worker loses what was on its way. */
  sent: Audio[];
  isHeard: boolean;
  isClosed: boolean;
  recording?: Recording;
}

/** Without a worker for this long nobody could close the microphone any more. */
const ALONE_MS = 10_000;

let take: Take | undefined;
let port = connect();
let alone = 0;
const ownVoice = new OwnVoice();
const player = new Player((key) => tell({ type: "played", key }));

const tell = (message: FromMic) => port.postMessage(message);

function connect(): chrome.runtime.Port {
  const opened = chrome.runtime.connect({ name: MIC_PORT });
  opened.onMessage.addListener(hear);
  opened.onDisconnect.addListener(() => {
    if (!chrome.runtime?.id) return void close(take?.key);
    port = connect();
    // A worker that was stopped meanwhile cannot say when the voice has ended.
    speaking(false);
    player.silence();
    for (const audio of take?.sent ?? []) tell(audio);
    if (take && !take.isClosed) alone ||= window.setTimeout(() => close(take?.key), ALONE_MS);
  });
  return opened;
}

function send(to: Take, samples: Int16Array): void {
  const audio: Audio = { type: "audio", key: to.key, sequence: to.sequence++, samples: toBase64(samples) };
  to.sent.push(audio);
  tell(audio);
}

/** One piece from the microphone, on its way to the worker. */
function pass(to: Take, samples: Float32Array): void {
  const { key } = to;
  const { pieces, hasInterrupted } = ownVoice.take(samples);
  for (const piece of pieces) send(to, toInt16(piece));
  if (hasInterrupted) tell({ type: "interrupted", key });
  tell({ type: "level", key, level: ownVoice.isSpeaking ? 0 : loudness(samples) });
  if (to.isHeard || ownVoice.isSpeaking || !isHeard(samples)) return;
  to.isHeard = true;
  tell({ type: "heard", key });
}

function speaking(on: boolean): void {
  const rest = ownVoice.speaking(on);
  if (take && !take.isClosed) for (const piece of rest) send(take, toInt16(piece));
}

/** Asked for once. The browser keeps it up to date, so a press does not wait for the answer. */
const permission = navigator.permissions.query({ name: "microphone" });

async function why(): Promise<"ask" | "refused"> {
  const { state } = await permission;
  return state === "prompt" ? "ask" : "refused";
}

async function open(key: string, startedAt: number): Promise<void> {
  await close(take?.key);
  const mine: Take = { key, sequence: 0, sent: [], isHeard: false, isClosed: false };
  take = mine;
  const { state } = await permission;
  if (state === "prompt") return tell({ type: "not-opened", key, why: "ask" });
  let hasBegun = false;
  try {
    mine.recording = await record((samples) => {
      if (!hasBegun) {
        const missed = Date.now() - startedAt - (samples.length / 16_000) * 1000;
        for (const piece of silence(missed)) send(mine, piece);
      }
      hasBegun = true;
      pass(mine, samples);
    });
  } catch {
    return tell({ type: "not-opened", key, why: await why() });
  }
  // Released before the microphone was there.
  if (mine.isClosed) return mine.recording.close();
  // Only now may anything say "listening".
  await mine.recording.began;
  if (!mine.isClosed) tell({ type: "opened", key });
}

async function close(key: string | undefined): Promise<void> {
  if (!take || take.key !== key || take.isClosed) return;
  const mine = take;
  mine.isClosed = true;
  await mine.recording?.close();
  tell({ type: "closed", key: mine.key });
}

function hear(message: ToMic): void {
  clearTimeout(alone);
  alone = 0;
  if (message.type === "open") void open(message.key, message.startedAt);
  else if (message.type === "close") void close(message.key);
  else if (message.type === "speaking") speaking(message.on);
  else if (message.type === "play") player.play(message);
  else if (message.type === "silence") player.silence();
  else if (take?.key === message.key)
    take.sent = take.sent.filter(({ sequence }) => sequence > message.sequence);
}

prepare();
