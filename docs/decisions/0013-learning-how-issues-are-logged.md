# 13. A picked tracker is set up from how the person already logs issues

**Date:** 25 December 2026. **Decided by:** the person: "ideally inferred from the users notes on how he already use the
tool - we could ask his claude of like 'hey, how do you log a bug / question / something through this connector' while
trying to add it".

## Why

The description of a tool does not say which site, project or type a person uses, and never names the fields a team
added itself. The person's AI often knows: it has notes about the tracker, and it can look at past issues.

## What

- After the tool is read, a second session of the AI is asked how this person logs a bug, an improvement and a question
  there. The card with the tool is there already, so nobody has to wait for it.
- **Notes are handed over as text.** Exploroo finds the parts of the person's own `CLAUDE.md` files, skills, commands,
  rules and memory that name the tracker, from all their projects, and puts at most 24,000 letters into the question.
  Loading the settings of those projects instead could start programs that a cloned repository names. Files behind a
  link that leads out of the project are not read. The notes go to the AI they were written for, and nowhere else.
- **The AI may look things up, and nothing else.** That session has one connector. A gate of its own lets a tool run only
  when its name has a word such as get, list or search and no word such as create, update or run, at most twelve times.
  What a tool claims about itself does not count.
- **Code places the values.** A value must fit the tool, may not take the issue's own title or text out, and may differ by
  kind. What does not fit is left out. What stays open is asked with the tracker's own list.
- **The person sees every value with where it comes from**, can choose another one, and says yes once. The first issue
  still shows the exact call.

## What it costs

- About half a minute of the AI and some of its usage, once for each tracker that is picked.
- The names of tools are the only sign of what they do. A tool named `get_...` that changes something would run.
- Only Claude Code can do this, because Codex cannot be held back from calling tools during a look.
- A note can be old or come from a cloned repository. Its value is only a proposal with its source beside it.

Verification: `reading.test.ts`, `habits.test.ts`, `notes.test.ts`, `look.test.ts`, `engine.trackers.test.ts`,
`scripts/live-pick.mjs`.
