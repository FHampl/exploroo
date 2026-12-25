# 10. An update takes over from the Exploroo that still runs

**Date:** 25 December 2026. **Decided by:** Claude, after the person's own hub from before an update kept running for
three hours and ignored the new panel. Adds to decision 0006.

- **The hub's door says when the hub was built.** The build writes the time in. A relay that is newer than the hub it
  finds asks it to make room, waits for it to close its files, and starts the new one.
- **An issue on its way arrives first.** The old hub ends once no delivery is open. Until then the relay uses it.
- **Only newer replaces older.** An older relay joins a newer hub, so two copies on one computer never end each other in
  turns.
- **A hub from before this rule has no time on its door.** It is ended by its process number, only after it let the relay
  in, so the number is certainly a hub's.
- **It happens at once, also while a session is on.** Drafts are on disk and stay, and the extension starts the session
  again if its own worker still knows it. Waiting for the session to end would leave an old hub with a new panel for
  hours, which is the fault this fixes.

Verification: `update.live.test.ts`.
