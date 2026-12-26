# 16. The person can change an issue that was sent

**Date:** 26 December 2026. **Asked for by:** the person ("we should be able to edit the sent ones where possible").
**Decided by the person:** Save sends the change at once, the first one in each tracker shows the exact call, and sent
issues stay until Stop. The rest is Exploroo's choice.

## Why

Until now Exploroo could only create. With approval switched off an issue leaves unread, so a mistake in it could only be
put right in the tracker.

## What

- **A second approved tool for each tracker.** It is kept beside the first one in the settings, which is a guarded path,
  so it needs the person's yes. The AI only copies its description. Code decides which field takes what.
- **The gate knows a change from a new issue.** An approval names the issue it may change. The gate lets one call through
  when the tool is the one for changes, the field that names the issue holds that issue, and the person pressed the
  button. Switching approval off covers new issues and never a change.
- **The issue is the one the tracker named in its answer** when it was made. Only the outermost object of that answer
  counts, because an id further in can belong to a project or a person. Without one, there is no Edit.
- **The tool for changes is never the one that creates.** Some trackers have one tool for both, told apart by a value.
  A wrong value would make a second issue, so those cannot be changed from here yet.
- **In a file** the old text must be there exactly once. Otherwise somebody changed it, and nothing is written.

## What it costs

- If a colleague changed the same field in the tracker since, the person's text takes its place. Exploroo does not read
  the issue first.
- The description is one field, so a small correction in it sends all of it.
- The first Edit in a tracker waits some seconds for the AI to look.
- A session report is written whole each time, so what was typed into it by hand is lost, as it was before.

Verification: `change-call.test.ts`, `gate.test.ts`, `engine.sent-issues.test.ts`, `find-issue.test.ts`, `files.test.ts`,
`e2e/sent-issues.spec.ts`.
