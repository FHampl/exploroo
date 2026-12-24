/** The hidden document: the only place with a microphone. It outlives a stopped worker, so a remark can go on. */
import { type FromMic, MIC_PORT, type ToMic } from "./mic-line.js";
import { T, prepare, type Recording, record } from "./recorder.js";
import { isHeard, silence, toBase64, toInt16 } from "./samples.js";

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

const tell = (message: FromMic) => port.postMessage(message);

function connect(): chrome.runtime.Port {
  const opened = chrome.runtime.connect({ name: MIC_PORT });
  opened.onMessage.addListener(hear);
  opened.onDisconnect.addListener(() => {
    if (!chrome.runtime?.id) return void close(take?.key);
    port = connect();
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

async function why(): Promise<"ask" | "refused"> {
  const { state } = await navigator.permissions.query({ name: "microphone" });
  return state === "prompt" ? "ask" : "refused";
}

async function open(key: string, startedAt: number): Promise<void> {
  T.got = Date.now();
  await close(take?.key);
  const mine: Take = { key, sequence: 0, sent: [], isHeard: false, isClosed: false };
  take = mine;
  const { state } = await navigator.permissions.query({ name: "microphone" });
  if (state === "prompt") return tell({ type: "not-opened", key, why: "ask" });
  let hasBegun = false;
  try {
    mine.recording = await record((samples) => {
      if (!hasBegun) {
        tell({ type: "times", first: Date.now() - (samples.length / 16) - startedAt, ...Object.fromEntries(Object.entries(T).map(([k, v]) => [k, v - startedAt])) } as never);
        const missed = Date.now() - startedAt - (samples.length / 16_000) * 1000;
        for (const piece of silence(missed)) send(mine, piece);
      }
      hasBegun = true;
      send(mine, toInt16(samples));
      if (mine.isHeard || !isHeard(samples)) return;
      mine.isHeard = true;
      tell({ type: "heard", key });
    });
  } catch {
    return tell({ type: "not-opened", key, why: await why() });
  }
  // Released before the microphone was there.
  if (mine.isClosed) return mine.recording.close();
  tell({ type: "opened", key });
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
  else if (take?.key === message.key)
    take.sent = take.sent.filter(({ sequence }) => sequence > message.sequence);
}

prepare();
