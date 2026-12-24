---
name: ex-verify
description: Prove an Exploroo change on the running product, with evidence. Use for anything a person can see, hear or lose, before saying it works.
---

# Verify live

Tests pass on stand-ins. A change is verified when the real extension, the real hub and a real browser did it.

1. **Build what you changed:** `pnpm build`. An old `dist` proves nothing.
2. **Start it:** `pnpm live` opens a browser with the extension, registers this checkout's hub in a throwaway profile
   and serves the fixture apps. It never touches the person's own browser profile or settings.
3. **Do what a person does.** Start a session, move, click, mark, talk or type, approve. Reach it through the interface,
   not through an API or a script that calls inside.
4. **Look.** Take a picture before and after and open both. Read every word on them. Check the side effect too: the file
   that was written, the connector's log, the evidence folder that must be empty.
5. **Try to break it once:** reload in the middle, close the panel, go to a site that is not allowed, cut the network.
6. **Record it** in `docs/verification.md`: the criterion ids, what you did, what you saw, the date, the browser, the AI,
   and what you could not check and why. Synthetic speech, a fake AI or a stand-in connector is named as such.

Rules: use no real tracker unless the person said so for this run. Play no sound unless they know. Stop only what you
started.
