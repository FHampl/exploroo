/** The pack that listens and the one that speaks, as one download for the person. Listening is the one that is needed. */
import type { Health, Result, VoicePacks } from "@exploroo/core";
import type { NaturalVoice } from "@exploroo/protocol";
import { naturalVoices } from "./natural.js";
import type { Offer, PackStore } from "./packs.js";

/** The megabytes still to come. */
async function missing(store: PackStore, language: string): Promise<number> {
  return (await store.installed(language)) ? 0 : (store.offer(language)?.megabytes ?? 0);
}

export class BothPacks implements VoicePacks {
  readonly #ears: PackStore;
  readonly #mouth: PackStore;

  constructor(ears: PackStore, mouth: PackStore) {
    this.#ears = ears;
    this.#mouth = mouth;
  }

  async health(language: string): Promise<Health> {
    return this.#ears.health(language, await missing(this.#mouth, language));
  }

  /** `undefined` where the natural voice does not speak the language or does not fit the computer. */
  async natural(language: string, voice: string | undefined): Promise<NaturalVoice | undefined> {
    if (await this.#mouth.installed(language)) return naturalVoices(voice);
    const offer = this.#mouth.offer(language);
    return offer && { megabytes: offer.megabytes, voices: [] };
  }

  /** What is not here yet, together. */
  async offer(language: string): Promise<Offer | undefined> {
    const offers = [];
    for (const store of [this.#ears, this.#mouth]) {
      const offer = (await store.installed(language)) ? undefined : store.offer(language);
      if (offer) offers.push(offer);
    }
    if (offers.length === 0) return undefined;
    return {
      megabytes: offers.reduce((sum, { megabytes }) => sum + megabytes, 0),
      credit: offers.map(({ credit }) => credit).join(" "),
    };
  }

  /** Listening first, so that a broken line leaves the part that matters more. */
  async install(language: string, onProgress: (done: number) => void): Promise<Result<undefined>> {
    const ears = await missing(this.#ears, language);
    const mouth = await missing(this.#mouth, language);
    const all = Math.max(1, ears + mouth);
    const listens = await this.#ears.install(language, (done) => onProgress((done * ears) / all));
    if (!listens.ok) return listens;
    if (mouth > 0) {
      const speaks = await this.#mouth.install(language, (done) => onProgress((ears + done * mouth) / all));
      if (!speaks.ok) return speaks;
    }
    onProgress(1);
    return listens;
  }

  async remove(language: string): Promise<Result<undefined>> {
    const ears = await this.#ears.remove(language);
    const mouth = await this.#mouth.remove(language);
    return ears.ok ? mouth : ears;
  }
}
