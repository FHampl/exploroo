# 1. Speech recognition runs in the hub, not in Chrome

**Date:** 24 December 2026. **Decided by:** Claude, stated to Frantisek with the chance to object.

The architecture put Chrome's built-in on-device recognition first and a hub engine second. The person's browser is
Edge, and Chrome is not installed on the machine. One engine in the hub works the same in every Chromium browser and
in the later desktop surface, and it can be tested without a branded browser. It costs one model download.

Chrome's recognition is left out until someone needs it.

Verification: `spikes/voice/RESULT.md`, then `[TLK-3.a]` in the end-to-end tests.
