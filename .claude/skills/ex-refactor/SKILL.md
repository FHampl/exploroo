---
name: ex-refactor
description: Playbook for restructuring Exploroo code without changing what it does. Pins behaviour first, then moves in small verified steps. Use before any structural change.
---

# Refactor

1. **Pin the behaviour.** Run the tests of the area. If they do not cover what moves, write one that does.
2. **Name the structural problem.** "Cleaner" is not one. "Two modules decide the zone of a setting" is.
3. **Set the boundary.** List the files. Protocol shapes and package borders stay, or it is an `/ex-spec`.
4. **One move, one test run.** No behaviour change on the way.
5. **Delete what the move makes dead.** No shims and no re-exports of old names.
6. **`pnpm check`**, then read the diff: it does what step 2 says and nothing else.
