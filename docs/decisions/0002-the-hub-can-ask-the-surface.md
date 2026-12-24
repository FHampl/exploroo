# 2. An eleventh message: the hub can ask the surface

**Date:** 24 December 2026. **Decided by:** Claude, while writing the contracts.

The architecture lists ten messages. `evidence` answers a request from the hub, but none of the ten carries that
request. `need` is added: the hub asks for a picture, the page outline or the details of one mark, and the surface
answers with `evidence` and the same id.

The alternative was to send every picture and outline with every remark. That breaks "small by default, detail on
demand" and moves page content nobody asked for.

Verification: `packages/protocol/src/protocol.test.ts` and the conformance kit in `packages/testkit`.
