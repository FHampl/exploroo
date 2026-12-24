---
name: ex-spec
description: Turn a non-trivial Exploroo change into a one-page spec with a runnable "Done when", then cut it into vertical slices. Use before anything that crosses packages, adds a protocol message, or needs a design decision. Skip it for a tiny diff.
---

# Spec, then slices

The person makes every decision. You find every fact.

1. Restate the goal and the smallest change that meets it. Name the requirement ids it touches in `docs/requirements.md`,
   or write new ones with testable criteria.
2. Find the facts in the code and `docs/`. Never ask what the repo answers.
3. Check it against the ten design rules in `docs/architecture.md`. Breaking one needs a decision record first.
4. Ask all open decisions in one round, each with your recommendation and its trade-off.
5. Write one page in `docs/specs/`: goal, out of scope, decisions and who made them, `Done when:` a command that can
   fail, and the one-way doors it touches (protocol, settings schema, permissions, stored data).
6. Cut it into slices. Each goes through every layer it needs, fits one fresh context, and states Goal, Files, Done,
   Do not touch and Depends on. A protocol change is its own first slice.

Build each slice with `/ex-feature`, or hand it over with `/ex-brief`.
