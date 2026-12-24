---
name: ex-review
description: One independent review of a finished Exploroo change by a fresh agent that runs things. Use once per pull request, after pnpm check is green and before it is marked ready.
---

# Review

Start a fresh agent that has not seen the work. Give it the diff command, the base, the spec or criterion ids,
`CLAUDE.md` and `.claude/review-standards.md`. It may read and run, not edit.

> You did not write this and you do not trust the author's report. Verify by running things.
> 1. Does the change do what the criteria ask, no more and no less?
> 2. Correctness, security and data handling, by the review standards. Skip style.
> 3. Run `pnpm check` and the live checks. Revert-check new tests: each must fail without the change.
> 4. When you find a defect, sweep its class across the diff.
> 5. Prove each finding with a run or a concrete scenario at `file:line`. Mark what you could not reproduce
>    `SPECULATIVE` and rank it last. No findings is a valid result.
>
> End with `VERDICT: pass | fail` for `<sha>` and `## Rules this review wanted and could not find`.

If the diff touches the gate, delivery, masking, the socket, plug-ins, the in-page layer or a schema, run a second
review whose only question is how a hostile page, a fooled AI or a malicious repository gets through.

Fix what is proven, run the checks again, and hand the wanted rules to `/ex-correct`.
