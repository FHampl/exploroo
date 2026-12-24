# 6. A relay for the browser, and the hub beside it

**Date:** 25 December 2026. **Decided by:** Claude, from the live results in `spikes/bridge/RESULT.md`.

- **The browser starts a relay, not the hub.** A browser may stop the extension's worker at any time, and everything it
  started ends with it. The relay passes messages between the browser and the hub over a local socket only your account
  can open. The hub starts on the first relay. It ends 4 seconds after the last one, or 30 seconds while a session is on,
  so a restarted worker finds its session.
- **Pictures keep the active-tab grant.** Permission for a site does not allow screenshots, and the permission that
  always does would read every website. So on a new site the panel asks you to press the icon or the shortcut once more.
  A draft without a picture says so.
- **The first microphone permission is asked in an extension tab.** The panel cannot show that prompt.
- **The hub never sends more than 1 MiB in one message.** One byte more and the browser ends the connection.

Verification: `e2e` tests for a stopped worker, a move to another site and the size limit.
