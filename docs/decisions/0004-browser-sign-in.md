# 4. A port, for the length of a sign-in

**Date:** 24 December 2026. **Decided by:** Claude, while building the connectors.

The hub opens no network port, with one exception. When you click to sign in to a connector in the browser, the hub
listens on 127.0.0.1, on a random port and path, from the click until the matching answer, three minutes at most. Any
other request gets a 404. OAuth for installed programs needs this. A sign-in service on another host needs your yes.

Verification: the sign-in tests in `packages/hub/src/destinations`.
