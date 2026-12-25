/** Opens the microphone for one remark and closes it at once after. Between remarks nothing listens. */
import { RATE } from "./samples.js";

/** As it is, for the speech engine. Nothing in the browser may guess what is noise. */
const SOUND = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };
const LAST_PIECE_MS = 300;

export interface Recording {
  /** Ends with the first sound that is really recorded. What is said before that is lost. */
  began: Promise<void>;
  /** Closes the microphone and ends when the last piece was handed over. */
  close(): Promise<void>;
}

/** Made once and kept, so that the next remark starts without waiting for it. */
let made: Promise<AudioContext> | undefined;

function soundRoom(): Promise<AudioContext> {
  made ??= (async () => {
    // The browser brings the microphone's own rate to this one.
    const context = new AudioContext({ sampleRate: RATE });
    await context.audioWorklet.addModule("mic-worklet.js");
    return context;
  })();
  return made;
}

export function prepare(): void {
  void soundRoom()
    .then((context) => context.suspend())
    .catch(() => {
      made = undefined;
    });
}

export async function record(onPiece: (samples: Float32Array) => void): Promise<Recording> {
  const [stream, context] = await Promise.all([
    navigator.mediaDevices.getUserMedia({ audio: SOUND }),
    soundRoom(),
  ]);
  const source = context.createMediaStreamSource(stream);
  const pieces = new AudioWorkletNode(context, "pieces", { numberOfOutputs: 0 });
  let begun = () => {};
  const began = new Promise<void>((resolve) => {
    begun = resolve;
  });
  let ended = () => {};
  const end = new Promise<void>((resolve) => {
    ended = resolve;
  });
  pieces.port.onmessage = ({ data }: MessageEvent<Float32Array | "begin" | "end">) => {
    if (data === "begin") begun();
    else if (data === "end") ended();
    else if (data.length > 0) onPiece(data);
  };
  source.connect(pieces);
  await context.resume();
  return {
    began,
    async close() {
      for (const track of stream.getTracks()) track.stop();
      pieces.port.postMessage("end");
      await Promise.race([end, new Promise((resolve) => setTimeout(resolve, LAST_PIECE_MS))]);
      source.disconnect();
      pieces.disconnect();
      await context.suspend();
    },
  };
}
