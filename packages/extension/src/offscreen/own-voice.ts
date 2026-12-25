/** While Exploroo speaks: passes on silence, so that it does not hear itself, until the person talks over it (TLK-7.c). */
import { HEARD_FROM, loudnessOf } from "./samples.js";

/** Pieces of a tenth of a second. The first ones only teach how loud Exploroo itself is in this room. */
const LEARNING = 6;
/** A voice at the microphone is so much louder than one from the speaker. */
const LOUDER = 2;
/** Longer than a pause between two sentences. A person taken for the echo at first is forgotten after it. */
const REMEMBERED = 30;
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
  /** How loud Exploroo has come back through the microphone lately. Stays between sentences. */
  #echo: number[] = [];
  #kept: Float32Array[] = [];
  #loud: boolean[] = [];

  /** Gives what was kept back, silenced, when the voice has ended. */
  speaking(on: boolean): Float32Array[] {
    const rest = this.#kept.map(silent);
    this.#isSpeaking = on;
    this.#loud = [];
    this.#kept = [];
    return rest;
  }

  get isSpeaking(): boolean {
    return this.#isSpeaking;
  }

  take(samples: Float32Array): Passed {
    if (!this.#isSpeaking) return { pieces: [samples], hasInterrupted: false };
    this.#kept.push(samples);
    if (this.#isPerson(loudnessOf(samples))) {
      const pieces = this.#kept;
      this.#kept = [];
      this.speaking(false);
      return { pieces, hasInterrupted: true };
    }
    const old = this.#kept.splice(0, Math.max(0, this.#kept.length - KEPT_BACK));
    return { pieces: old.map(silent), hasInterrupted: false };
  }

  #isPerson(loudness: number): boolean {
    const isLoud = this.#echo.length >= LEARNING && loudness > Math.max(HEARD_FROM, ...this.#echo) * LOUDER;
    if (!isLoud) this.#echo = [...this.#echo, loudness].slice(-REMEMBERED);
    this.#loud = [...this.#loud, isLoud].slice(-LOOKED_AT);
    return this.#loud.filter(Boolean).length >= LOUD_NEEDED;
  }
}
