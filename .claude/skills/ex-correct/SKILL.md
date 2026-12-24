---
name: ex-correct
description: Turn a repeated mistake or a human review comment on Exploroo into a check instead of more prose. Use when the same class of mistake has happened twice.
---

# Correct

Pick the strongest fix that fits:

1. **Architecture:** make it impossible. One owner, internals unreachable.
2. **Types or schema:** make it fail to compile or to parse.
3. **A standards rule** in `scripts/standards/rules.mjs`, or a Biome rule.
4. **A hook** in `.claude/hooks`, for what only an agent does.
5. **One line** in `CLAUDE.md` or the review standards, only for judgement no check can make.

The error prints `file:line`, what is wrong, and `Fix:` with what to use instead. Prove it bites: add the real past
mistake to `scripts/standards/check.test.ts`. Delete the prose it replaces. A rule that fires on good code is removed,
not suppressed. The person owns the list of gates, so tell them what you added.
