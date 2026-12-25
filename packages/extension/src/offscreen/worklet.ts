/** Runs beside the sound and hands it over in pieces of a tenth of a second, and the rest when asked. */

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

/** The same as `PIECE` in `samples.ts`. This file is loaded on its own. */
const PIECE = 1600;

class Pieces extends AudioWorkletProcessor {
  #piece = new Float32Array(PIECE);
  #filled = 0;
  #hasBegun = false;

  constructor() {
    super();
    this.port.onmessage = () => {
      this.port.postMessage(this.#piece.slice(0, this.#filled));
      this.port.postMessage("end");
      this.#filled = 0;
    };
  }

  process([input]: Float32Array[][]): boolean {
    const [samples] = input ?? [];
    if (samples && !this.#hasBegun) {
      this.#hasBegun = true;
      this.port.postMessage("begin");
    }
    for (const sample of samples ?? []) {
      this.#piece[this.#filled++] = sample;
      if (this.#filled < PIECE) continue;
      this.port.postMessage(this.#piece, [this.#piece.buffer]);
      this.#piece = new Float32Array(PIECE);
      this.#filled = 0;
    }
    return true;
  }
}

registerProcessor("pieces", Pieces);
