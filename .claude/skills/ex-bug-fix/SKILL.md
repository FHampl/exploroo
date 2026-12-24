---
name: ex-bug-fix
description: Playbook for a bug or unexpected behaviour in Exploroo. Reproduce it, find the root cause, prove the fix with a test that is red without it. Use before fixing any bug or failing test.
---

# Bug fix

1. **Reproduce it** on the running product or with the failing test. If you cannot, stop and say so.
2. **Locate the side.** Page, worker, hub, AI or destination? `exploroo doctor` and the hub log say which link broke.
   The protocol is the seam: record the messages and see which side first said something wrong.
3. **Find the root cause.** Look at every caller of what you are about to touch. One guard where all pass beats a patch
   on the reported path.
4. **Red first.** Write the test, see it fail for the right reason, then make the smallest fix.
5. **Prove it.** Green with the fix, red without it, `pnpm check` green, then `/ex-verify`.
6. **Sweep the class.** Look for the same mistake elsewhere. Second time it happens, use `/ex-correct`.

After two failed attempts, hand it to a fresh agent with what you tried and ruled out.
