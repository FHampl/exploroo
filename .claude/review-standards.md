# Review standards

Read by the reviewer in `/ex-review`. Only what is specific to Exploroo. "None" is a valid answer. Skip style.
Every finding cites `file:line` and is proven by a run or a concrete failure scenario.

`BLOCKER` a side effect without approval, a secret or audio leaving its place, lost remarks, a hostile page winning.
`MAJOR` a real defect or a design that will not hold. `MINOR` works but will cost later.

## The gate

- Every side effect passes the policy gate: connector calls, settings, plug-in calls, agent tool requests, file writes.
- The gate denies by default. An unknown tool, path or zone is refused or asked, never allowed.
- An approval is bound to the exact text approved. Changed text, a second use or another draft is refused.
- One approval makes at most one issue, also after a crash, a timeout, a retry or a double click.

## What the page says is data

- Page text reaches the AI only in marked data fields or tool results, and cannot close or forge the marking.
- The in-page layer trusts no page global, ignores untrusted events and holds nothing secret.
- The panel renders text as text. No markup, link target or image source comes from the page or the AI unchecked.
- Messages from a content script are checked against the tab and origin that sent them.

## Secrets and voice

- No value of an input field is read unless switched on for the site, and never for password, code, token or card fields.
- Masking happens before the message leaves the page, and again in the hub before the AI and before the disk.
- No key, token or remark text in a log, an error message or a process argument list.
- No type that leaves the machine can carry audio.

## Processes and connections

- The hub opens no port. The socket and its token are private to the user. Child processes die with the hub.
- Everything outside has a timeout, a size limit and a failure path that keeps the remark.
- Two messages at once, a reload, a closed browser and a restarted worker leave a correct state.
- No path is joined from outside text without a check. No shell string is built from outside text.
- macOS, Windows and Linux differ only behind `packages/hub/src/platform`.

## The person

- The state on screen is true at every moment. "Logged" appears only after the tracker answered.
- Every error says what happened, what is safe and what to do next.
- Works by keyboard, at 320 px, with reduced motion, at 4.5:1 contrast.

## Tests

- A test that passes against the unfixed code tests nothing. Say so.
- A security boundary has a test for the refused case.
- A `live` criterion is closed by a record in `docs/verification.md` that someone could repeat.
