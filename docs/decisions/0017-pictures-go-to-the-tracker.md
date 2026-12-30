# 17. The hub sends pictures to an address that a tracker names

**Date:** 30 December 2026. **Asked for by:** the person, for a tracker whose connector now takes files.
**Decided by:** Claude, for the person to confirm.

## Why

Connectors that take files do not take them in a tool call. They answer with a link to their storage, and the file goes
there. Until now the hub talked only to hosts that the settings name, and this host is known only once the tracker has
answered.

## What

- **The yes is to the tracker, not to the host.** The person allows Exploroo to upload pictures to this tracker with two
  named tools. The card says that they go to the address the tracker gives.
- **The gate lets each step through on its own:** the call for a link, one PUT to the address in the answer, and the call
  that attaches the file, which must name the issue that was just logged. Each needs a record of its own and is used up.
- **The address must be public and https.** A name inside a network, a number in place of a name and this computer are
  refused. This computer is allowed only where the tracker itself runs on it. Redirects are not followed.
- **The hub sends the bytes.** An AI that holds the connector sees the link, never the picture.
- **Code decides which field takes what**, from the descriptions of the two tools. The AI only copies those. A field that
  nothing fills means that the tracker cannot be used for this.

## What it costs

- A tracker that turns bad could name any public host, and the pictures of its issues would go there. It gets those
  issues anyway.
- Where an agent holds the connector, two more calls of the agent for each picture. They run after the issue is logged,
  so nobody waits.
- A lost answer to the last call can leave a picture on the issue twice after another try.

Verification: `picture-tools.test.ts`, `picture-call.test.ts`, `gate.pictures.test.ts`, `engine.uploads.test.ts`,
`upload.test.ts`, `e2e/uploads.spec.ts`.
