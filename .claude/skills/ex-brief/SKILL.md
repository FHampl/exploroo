---
name: ex-brief
description: Write the contract for Exploroo work handed to a subagent or a parallel worker. Use whenever you dispatch an agent.
---

# Brief

If you cannot write a complete brief, the task is a decision or research. Do that first.

- **Goal:** the outcome, why it matters, and the criterion ids it closes.
- **Files:** what to read, and the one folder this agent may write.
- **Done:** a command that can fail, and what must be seen live.
- **Do not touch:** other folders, `packages/protocol` unless it is the owner, git history, anything outside the repo.
- **Already ruled out:** what you know, so nobody derives it again.
- **Stop conditions:** an unclear scope, a check that would have to be weakened, a way around the policy gate.
- **Report:** first line `STATUS: done | partly done | blocked`, what changed, commands with results, what was not
  verified, last line `NEEDS: <or nothing>`.

One writer per folder. Four or five agents at once at most. A report is a claim: run the done command yourself.
Give a reviewer the diff and the spec, never your conclusion.
