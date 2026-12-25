# 7. Parakeet listens in the hub, the browser speaks

**Date:** 25 December 2026. **Decided by:** Claude, from the measurements in `spikes/voice/RESULT.md`.

- **Listening:** Parakeet v3, in a process of its own. Of 13 engines it had the best balance: 1 to 9 % wrong words, the
  final text 0.13 s after the key is released, and times for every word, which put a mark in the right place.
- **Speaking** (now only the fallback, see 0009): the extension, with `chrome.tts` and voices on the device only. One way for macOS and Windows.
- **Not known yet:** how well it understands a real person with an accent. All measured speech was synthetic.

Verification: the live tests in `packages/hub/src/speech` and `[TLK-3.a]` in `e2e`.
