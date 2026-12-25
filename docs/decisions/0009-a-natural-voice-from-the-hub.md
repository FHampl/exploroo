# 9. A natural voice, made in the hub

**Date:** 25 December 2026. **Decided by:** the person asked for a better voice ("this sounds like total machine").
Claude chose the engine from measurements. Replaces the speaking part of decision 0007.

- **Kokoro 82M** makes the sound, in a process of its own like the one that listens. The hidden document of the
  extension plays it. Four voices, chosen in the settings. Nothing leaves the device.
- **We read the text ourselves.** The model silently leaves out every word its list does not hold: "dropdown",
  "webhook", "URL" and every number. `program/reading` turns numbers into words, joins and spells, and guesses names. This
  also keeps out espeak-ng, whose licence is GPL.
- **The browser speaks when it must:** without the pack, in another language, on a computer with less than 12 GB, when the
  first sound takes more than 4 seconds, or when the process fails.

Compared on an M4 Max with the same sentences, each written down again by Parakeet:

| Engine | Result |
|---|---|
| Kokoro, full size, 360 MB | Every word right once we read the text. A 4 second sentence takes 0.9 s, its first part less |
| Kokoro, 8 bit, 150 MB | The same words, half as fast |
| Pocket TTS, five voices | Often lost the first word or said a phrase twice |
| Supertonic 3 | Fast. Read amounts wrong and swallowed word ends |

**Cost:** one more download of 360 MB, and about 900 MB of memory while a session runs. English only.

**Not known yet:** how it sounds to people. No engine here was judged by ear, only by the words that came back.

Verification: `live-mouth.test.ts`, `natural.spec.ts`, and the row "Words to the first sound of a reply" in `pnpm budgets`.
