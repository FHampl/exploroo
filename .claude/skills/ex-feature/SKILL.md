---
name: ex-feature
description: Playbook for building an Exploroo feature or one slice of a spec. Proves the behaviour with a test that fails without the change, then shows it on the running product. Use before writing code for any new behaviour.
---

# Feature

1. **Know the done check.** The criterion ids from `docs/requirements.md`, the command that must pass, and the test that
   must fail without the change.
2. **Find its place.** Decisions go in `core`, I/O in `hub`, capture and display in `extension`, shapes in `protocol`.
   A side effect goes through the policy gate. If it fits nowhere, stop and use `/ex-spec`.
3. **Reuse first.** Follow the nearest similar feature in files, names and patterns.
4. **Red first.** Write the test with the id in its title, run it, and see it fail for the intended reason. Name the real
   bug it would catch. Fakes come from `packages/testkit` and stand only at the outer edge.
5. **Build the minimum.** Small files, one job each. Split by responsibility before the standards check tells you to.
6. **Green.** `pnpm check`.
7. **Prove it live** with `/ex-verify` for anything a person can see, hear or lose.
8. **Report** the commands and what they returned. If the work outgrew the slice, say so and stop.

Never weaken a test, a limit or a boundary to get green. If one is wrong, change it on its own, with the reason.
