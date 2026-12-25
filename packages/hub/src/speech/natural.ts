/** The natural voices a person can choose from. The first is the default. */
import type { NaturalVoice } from "@exploroo/protocol";

/** `speaker` is the number in the model, and `gain` makes all of them as loud as the voices of the system. */
const VOICES = [
  { id: "heart", label: "Heart, a woman's voice", speaker: 3, gain: 2.4 },
  { id: "bella", label: "Bella, a woman's voice", speaker: 2, gain: 2.1 },
  { id: "michael", label: "Michael, a man's voice", speaker: 16, gain: 2.4 },
  { id: "fenrir", label: "Fenrir, a man's voice", speaker: 14, gain: 1.6 },
] as const;

/** Without a choice the default. A voice of the browser that was named on purpose stays the one. */
const chosenOf = (wanted: string | undefined) =>
  wanted === undefined ? VOICES[0] : VOICES.find(({ id }) => id === wanted);

export interface VoiceNumbers {
  speaker: number;
  gain: number;
}

export const speakerOf = (wanted: string | undefined): VoiceNumbers | undefined => chosenOf(wanted);

export function naturalVoices(wanted: string | undefined): NaturalVoice {
  const chosen = chosenOf(wanted)?.id;
  return { voices: VOICES.map(({ id, label }) => ({ id, label })), ...(chosen && { chosen }) };
}
