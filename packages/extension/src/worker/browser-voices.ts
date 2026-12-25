/** Chooses among the voices of the browser: only those that live on the device, and never a joke voice if it can. */

type Voices = readonly chrome.tts.TtsVoice[];

/** The browser lists the system's joke voices beside the real ones, in the order of the alphabet. */
const JOKES =
  /^(albert|bad news|bahh|bells|boing|bubbles|cellos|fred|good news|jester|junior|kathy|organ|ralph|superstar|trinoids|whisper|wobble|zarvox)\b/i;
/** Real languages, but voices that sound like an old machine. Better than none. */
const MACHINES = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

const primary = (language: string) => language.toLowerCase().split(/[-_]/)[0];

/** Never a voice of a service, because a reply can hold what the app shows. Without `remote: false` it counts as one. */
export function voiceFor(voices: Voices, language: string, wanted?: string): string | undefined {
  const local = voices.filter(({ remote, voiceName }) => remote === false && voiceName);
  if (wanted && local.some(({ voiceName }) => voiceName === wanted)) return wanted;
  const speaks = local.filter(({ lang }) => lang && primary(lang) === primary(language));
  const rank = ({ lang, voiceName = "" }: chrome.tts.TtsVoice) =>
    (JOKES.test(voiceName) ? 4 : 0) +
    (MACHINES.test(voiceName) ? 2 : 0) +
    (lang?.toLowerCase() === language.toLowerCase() ? 0 : 1);
  return speaks.sort((a, b) => rank(a) - rank(b))[0]?.voiceName;
}
