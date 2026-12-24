# 3. Start the agent you installed, under our own options

**Date:** 24 December 2026. **Decided by:** Claude, from the live results in `spikes/agents/RESULT.md`.

- The hub starts the Claude Code, Codex or Grok Build already on the machine and ships none of them. Their binaries weigh
  over 300 MB each, against a 50 MB budget for the hub.
- An agent does **not** always ask before a tool call. An always-allow rule, a hook or its default mode can switch that
  off. The adapter therefore sets the options that switch it back on, and the test matrix from the experiment is its
  contract. A request whose tool or fields cannot be seen is refused.
- The two ACP adapters are bundled into the hub's build, 6 MB together. **Before a public release:** the Claude adapter
  contains Anthropic's agent SDK, which is not open source. Check its terms, or let `exploroo setup` install that adapter.
- An agent that fails the matrix shows "approval is not enforced" for its own connectors.
- The agent starts with the session, not with the first remark.

Verification: the permission tests in `packages/hub/src/ai` and the live records in `docs/verification.md`.
