/** While Exploroo speaks: passes on silence, so that it does not hear itself, until the person talks over it (TLK-7.c). */
import { HEARD_FROM, loudnessOf } from "./samples.js";

/** Pieces of a tenth of a second. A sentence cut shorter says too little about how loud Exploroo is in this room. */
const LEARNT_FROM = 12;
/** A voice at the microphone is so much louder than one from the speaker. */
const LOUDER = 2;
/** So many of the last pieces must be loud: a door or a cough is shorter. */
const LOOKED_AT = 4;
const LOUD_NEEDED = 3;
/** Kept back, so that the first word of an interruption is not lost. */
const KEPT_BACK = 12;

export interface Passed {
  /** What goes on to the speech engine, in order and without a gap. */
  pieces: Float32Array[];
  hasInterrupted: boolean;
}

const silent = ({ length }: Float32Array) => new Float32Array(length);

export class OwnVoice {
  #isSpeaking = false;
  /**
   * How loud a whole sentence of Exploroo came back through the microphone. Until that is known nothing interrupts it:
   * the browser says "begins" up to a second before the first sound, so the start of a sentence teaches nothing.
   */
  #echo: number | undefined;
  #heard: number[] = [];
  #kept: Float32Array[] = [];
  #loud: boolean[] = [];

  /** Gives what was kept back, silenced, when the voice has ended. */
  speaking(on: boolean): Float32Array[] {
    if (this.#heard.length >= LEARNT_FROM) this.#echo = Math.max(HEARD_FROM, ...this.#heard);
    return this.#turn(on);
  }

  get isSpeaking(): boolean {
    return this.#isSpeaking;
  }

  take(samples: Float32Array): Passed {
    if (!this.#isSpeaking) return { pieces: [samples], hasInterrupted: false };
    this.#kept.push(samples);
    if (this.#isPerson(loudnessOf(samples))) {
      const pieces = this.#kept;
      // It may have been Exploroo itself, on a louder speaker than before. The next sentence is heard out and teaches it.
      this.#echo = undefined;
      this.#turn(false);
      return { pieces, hasInterrupted: true };
    }
    const old = this.#kept.splice(0, Math.max(0, this.#kept.length - KEPT_BACK));
    return { pieces: old.map(silent), hasInterrupted: false };
  }

  #turn(on: boolean): Float32Array[] {
    const rest = this.#kept.map(silent);
    this.#isSpeaking = on;
    this.#heard = [];
    this.#loud = [];
    this.#kept = [];
    return rest;
  }

  #isPerson(loudness: number): boolean {
    this.#heard.push(loudness);
    this.#loud = [...this.#loud, this.#echo !== undefined && loudness > this.#echo * LOUDER].slice(
      -LOOKED_AT,
    );
    return this.#loud.filter(Boolean).length >= LOUD_NEEDED;
  }
}
