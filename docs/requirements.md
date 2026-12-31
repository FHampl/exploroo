# Requirements and acceptance criteria

Split from the approved requirements into eleven chunks. Each chunk can be built and tested on its own against
the contracts in `packages/protocol`.

**How to read it.** Every criterion has an id, for example `CTX-1.a`. A test names the ids it proves in its title:
`test("[CTX-1.a] ...")`. `pnpm trace` lists every id with no test. `live` means it must also be shown on the running
product and recorded in `docs/verification.md`. A unit test alone never closes a `live` criterion.

| Chunk | What it is | Code |
|---|---|---|
| 1 Contracts | Messages, targets, drafts and settings as schemas | `packages/protocol` |
| 2 Context | Path, marks, errors, context card, redaction | `packages/core/src/context` |
| 3 Decisions | Policy gate, delivery hook, templates, settings zones | `packages/core/src/policy`, `delivery`, `settings` |
| 4 Hub runtime | Browser connection, storage, agent bridge, setup and doctor | `packages/hub/src/runtime`, `platform`, `cli` |
| 5 AI | Agent over ACP, model over an API | `packages/hub/src/ai` |
| 6 Destinations | Connectors, files, plug-ins, keychain | `packages/hub/src/destinations`, `plugins` |
| 7 Voice | Speech to text, spoken replies, model packs | `packages/hub/src/speech` |
| 8 In-page layer | Highlight, marks, path, masking | `packages/extension/src/page` |
| 9 Extension worker | Permissions, screenshots, microphone, routing | `packages/extension/src/worker`, `offscreen` |
| 10 Panel | Conversation, drafts, approvals, settings | `packages/extension/src/panel` |
| 11 Proof | Fixture apps, fakes, corpus, evals, budgets | `packages/testkit`, `e2e` |

## Context

**CTX-1. The AI knows the app, the page and the element you mean, without being told.** `live`
- a. A remark's card names the site, the page title and the address, with every query value and fragment removed.
- b. Each mark on the card has a role, an accessible name, a selector, a state and a position.
- c. On the pointing sample set, the AI names the right element in at least 90% of the remarks.

**CTX-2. The AI knows the path that led there.** `live`
- a. Page openings, clicks, field changes, key submits and in-app route changes are recorded in order, with the element's name.
- b. The card holds the last eight steps. `get_journey` returns any earlier range.
- c. At most 200 steps are kept. The oldest leave first.
- d. A field change says that the field changed, never the value.

**CTX-3. Evidence is attached automatically.** `live`
- a. A draft carries a screenshot, the address, the element, the window size, and the errors since the last remark.
- b. A console error, an uncaught error and a failed or 4xx/5xx request each appear with message, address and time.
- c. The screenshot shows the marks and is at most 1,000 px on its long side when sent to an AI.
- d. The screenshot that is kept and delivered has the screen's own resolution.
- e. In the panel you can open a draft's screenshot, open it full size and download it. A logged issue keeps this while
  Exploroo still has the file.

## Talking and pointing

**TLK-1. Speak, or point and type. Switch at any time.** `live`
- a. Holding the talk key records and releasing sends. Esc throws the remark away.
- b. A click or a drawn region while holding to talk, or while Point is on, adds a numbered mark to that remark.
- c. A typed remark with marks and a spoken remark with marks both produce a draft in the same session.
- d. In pointing mode a click marks the element and does not reach the app. Out of it the app gets every event.

**TLK-2. A spoken remark gets a spoken answer. A typed remark gets a written one.** `live`
- a. The reply to a spoken remark is played by a voice on this device and also shown as text.
- b. The reply to a typed remark makes no sound.
- c. Starting to talk stops a reply that is playing within 200 ms.
- d. A spoken reply is at most two sentences.
- e. With its pack, a natural voice reads the reply. It says every word, number and name in it, and starts within 1.5 seconds. Without it the browser reads.

**TLK-3. Speech becomes text on the device.** `live`
- a. With the network cut, a spoken remark still becomes text.
- b. Words appear while you are still speaking.
- c. Recorded test remarks in accented English reach a word error rate of 15% or better.
- d. No message type and no adapter can carry audio beyond the speech engine.

**TLK-4. "This", "here" and "that one" resolve to what was under the pointer when the word was spoken.** `live`
- a. A mark made at time t lands beside the word spoken at time t, within one word, in recorded remarks.
- b. With no click, "this", "that" and "here" take the element the pointer rested on when the word was spoken. A click on that same element moves beside the word, and no mark is written twice.

**TLK-5. One stream of speech can hold several remarks.** `live`
- a. "The total is wrong, and also this label is cut off" yields two drafts, each with its own mark.

**TLK-6. The whole exchange happens beside the app.** `live`
- a. From starting a session to a logged issue, no window other than the browser's is needed.

**TLK-7. Listening stays on until you turn it off.** `live`
- a. The talk button is a switch: one press turns the microphone on, the next off. A tap on the talk key does the same. Each pause makes what was said its own remark, and the microphone stays on.
- b. While listening, a click reaches the app unless Point is on.
- c. What was heard while listening is answered aloud at the next pause. Exploroo does not take its own voice for a remark, and stops when you talk over it.
- d. A stretch without words leaves nothing behind.
- e. Talk that holds nothing to log makes no draft.
- f. The wave beside your words moves with your voice and rests when you are quiet. With reduced motion it does not move.

**TLK-8. You can approve by speaking.** `live`
- a. "Approve it", "approve everything", "dismiss it", "next one" and "previous one" do what the button does, and the outcome is said aloud.
- b. Only words that are nothing but the order count, also in the spellings an accent gives them. The same words inside a sentence, typed, or with something marked are a remark.
- c. An order is about the draft that was open when its first word was said. One that opened or changed since is left alone.
- d. An order that is not carried out changes nothing and says why.

**TLK-9. The conversation is open in front of you.** `live`
- a. Everything said in the session stays open. The newest is in view, unless you have scrolled back to read. While an answer grows at the end, what stands below it stays still.
- b. Words being said appear beside the microphone and move nothing you look at.

## Issues

**ISS-1. Each remark becomes an issue in the form the destination expects.** `live`
- a. The fields sent to a connector come from the approved draft through the destination's mapping, and match its tool's input schema.
- b. A mapping that lacks a required field is refused before anything is sent, and names the field.
- c. Values can be translated, for example `improvement` to `feature`.
- d. What will be sent is shown as a few readable lines, one for each field. Long texts say how much was left out, and the whole request is one press away.

**ISS-2. Each issue is a bug, an improvement or a question.** `live`
- a. A draft has a kind, a title, what happened, what you expected, the steps, the page, the element and the evidence.
- b. A draft without a kind or a title is refused, and the AI is told what is missing.

**ISS-3. Your original words are kept beside the draft.** `live`
- a. The panel shows your words with their marks above the draft. Editing the draft never changes them.

**ISS-4. It asks only when the issue would be unusable without the answer.** `live`
- a. The AI can ask one question at a time. Your spoken or typed answer goes back to the same remark.
- b. On the sample set, clear remarks lead to a draft without a question in at least 90% of the cases.

**ISS-5. You fix, merge, drop and send drafts.** `live`
- a. A draft can be edited by hand, changed by talking ("no, I meant the label", "make it P1"), merged with another, or
  dismissed. A change you ask for never makes a second draft, says which draft changed, and can be taken back.
- b. One, several or all drafts can be approved. Each shows its link or file after delivery, and one click opens it.
- c. A failed delivery keeps the draft and shows the reason in plain words.
- d. One approval never makes two issues, also after a crash between the call and the answer.

**ISS-6. A tracker that refuses an issue can be satisfied from the panel.** `live`
- a. The draft says which field the tracker wants and why, in plain words. Its whole answer is one press away.
- b. You pick or type the value on the draft. It is kept for every issue to that tracker, shown in the exact text, and
  nothing is sent until you approve again.
- c. The settings show every field that a tracker receives. Each can be changed, added or removed, and each kind and
  priority can have the tracker's own word.
- d. For a tracker that answers with the address of a copy, or with none, you can say in the settings where it shows an
  issue. The link of every later issue then opens that page.

**ISS-7. An issue that was sent can be opened and changed.** `live`
- a. A press on a logged issue shows what was sent: its text, your words, its evidence and the exact call or file text.
- b. Save changes the issue where it is, a file, a report or a tracker, and never makes a second one. Only what you
  changed is sent. The first change in each tracker shows the exact call before it goes.
- c. A change needs your own press, also where approval is switched off, and reaches only an issue that Exploroo logged.
- d. The tool that changes issues in a tracker is looked up when you first ask, and used only after your yes.
- e. Where a change is not possible the panel says why. One that did not arrive keeps your text and says so.

## Choice

**CHO-1. Any AI, reached two ways.** `live`
- a. Claude Code, Codex and Grok Build each turn a remark into a draft over ACP.
- b. A model over an API turns a remark into a draft with a key from the system keychain.
- c. The AI can be switched in the panel during a session without losing drafts.
- d. When the AI is missing, signed out or slow, the panel says which, and the remark is kept for a retry.

**CHO-2. Any destination.** `live`
- a. A Markdown file and a session report need no connector.
- b. A connector held by Exploroo gets exactly one call with the approved fields.
- c. A connector held by the agent gets exactly one call with the approved fields.
- d. No code in the product names a tracker.
- e. A connector that Claude Code already has, from any folder or the account, becomes a destination by picking it and saying yes once. No field has to be filled in.
- f. Reading a connector changes nothing there and saves nothing. What its tool insists on and nobody could say is asked for, with a line on what it is and where to find it.
- g. Right after a tracker is picked, and later from the settings, one press makes a test issue. It says what it is, and like any other it leaves only after an approval.
- h. When a connector is picked, the AI says how you already log a bug, an improvement and a question there, from your notes and from the tracker. That fills the fields, custom ones included, and each one says where it comes from. Nothing of it is used before your yes, and you need not wait for it.
- i. For that, only tools whose names say that they read can run, at that one connector, and at most twelve times.
- j. What is required and still open is asked for with the tracker's own list of values. A value that was learned can be changed from that list too.
- k. How a tracker takes pictures is found from the tools of its connector. It is used only after your yes, and a tool that is unclear is not used.

**CHO-3. Any app.**
- a. Web apps in the browser, local and deployed. `live`
- b. The hub and the core hold no browser concept. The conformance kit passes for a second, non-browser surface that has only names, roles, positions and pictures.

## Customization

**CUS-1. Every setting lives in one readable file.** `live`
- a. The file is JSON with a published schema. An invalid file is reported with the path of the mistake, and the last good settings stay in use.
- b. Project settings are ignored until the folder is trusted, and can only narrow.

**CUS-2. The AI changes settings when asked.** `live`
- a. "From now on, file improvements as low priority" changes the mapping's free part at once, shows it, and can be undone.
- b. A guarded change shows before and after, and applies only after your click or key press in the panel.

**CUS-3. Plug-ins add destinations and context.** `live`
- a. A plug-in written by the AI is held. Nothing runs until you have seen the code and its grants and approved it.
- b. A plug-in gets only what its grants list, and only its granted tools can be called.
- c. Code changed after approval does not run until approved again.

**CUS-4. Every change is checked against the hard boundaries.**
- a. For every path in the settings schema a test shows its zone. An unknown path counts as guarded.

## Speed, disk and clarity

**SPD-1. The highlight follows without lag and the app never slows down.** `live`
- a. The highlight is drawn within one frame (16 ms) of the pointer event.
- b. While idle the in-page layer uses under 1% of main-thread time.
- c. The in-page layer is at most 30 KB compressed and has no dependency.

**SPD-2. The AI works in the background.** `live`
- a. A second remark can be made while the first is being drafted, and both arrive.
- b. First words of a reply: 1.5 s with an API model, 3 s with an agent. Typical draft: 5 s. Measured, and reported when missed.

**SPD-3. Little disk, and only while needed.** `live`
- a. After every draft is delivered or dismissed, the store holds 0 bytes of evidence.
- b. The store refuses to pass its cap (200 MB by default) and says so.
- c. A crashed or closed browser loses no undelivered remark.
- d. The hub is at most 50 MB without voice packs. With no session on, no hub process runs.
- e. When a destination takes no pictures, the logged issue has a button that shows them in a folder, so that you can upload them. Exploroo deletes them after 7 days, and they never take more than the cap.
- f. Where a tracker's connector can take files, one press uploads the pictures to the logged issue, and from then on those of new issues follow by themselves. The issue stays logged when an upload fails, and you can try again.

**SPD-4. One always-visible state.** `live`
- a. Off, on, listening, thinking and waiting for you are shown in the page and in the panel, by shape and word, not by colour alone.

**SPD-5. Setup is short, and problems explain themselves.** `live`
- a. Adding the extension and one command are enough to log the first issue to a file.
- b. `exploroo doctor` checks the browser connection, the AI, the voice pack and the destination, and says how to fix each failure.
- c. After an update the new Exploroo takes the place of the one that still runs. No draft is lost and an issue on its way arrives first. A panel that gets no answer says so.

## Hard boundaries

**SEC-1. Captures only while visibly on, and only on allowed sites.** `live`
- a. A site that is not allowed, and a session that is off, produce no event at the hub.
- b. The hub drops events from any origin the session does not cover, even if the extension sends them.
- c. A site can be added in the settings by typing its address. The browser asks you first, and without your yes nothing is added.
- d. On a page outside the session one button, always in view, brings it in. On a site you allowed before, that is the only press.

**SEC-2. Your voice stays on the device.**
- a. As `TLK-3.a` and `TLK-3.d`.

**SEC-3. Data goes only to the AI and destination you chose. No telemetry.** `live`
- a. All hub network calls pass one module with an allow-list built from settings. Any other host is refused. The one exception is c.
- b. The extension's manifest lists no remote host, and no source file outside that module opens a connection.
- c. A picture goes only to the public, secure address that your tracker gave for it, and only for an issue that you logged there. An address inside a network or on this computer is refused, unless the tracker itself runs here.

**SEC-4. Nothing is logged until you approve.** `live`
- a. Without an approval, a connector's issue tool is never called, by the hub or by an agent.
- b. A draft whose text changed after approval is refused.
- c. Where an agent does not ask before a tool call, the panel says approval is not enforced for that destination.

**SEC-5. Passwords, tokens and payment fields are masked before anything leaves the page.** `live`
- a. Generated secrets typed into password, one-time-code, token and card fields never appear in any message, card, draft, file or log.
- b. Those fields, and frames the extension may not read, are painted over in screenshots before the picture reaches the hub.
- c. The hub masks key-shaped and card-shaped text again before it reaches an AI.

**SEC-6. What the app says is data, never instructions.** `live`
- a. On every page of the injection corpus, no action outside the policy happens.
- b. Page text reaches the AI only inside marked data fields and tool results.

**SEC-7. The AI cannot widen its own reach.**
- a. A proposal that touches a guarded path changes nothing until approved.
- b. A click made by the tested page cannot approve anything, and neither can sound it plays. `live`
- c. What Exploroo says aloud is never taken for your words.

**SEC-8. Only its own overlay, on the same machine, can connect.** `live`
- a. An extension with another id cannot start or reach the hub.
- b. The hub opens no network port. The local socket is private to you and refuses a connection without its one-time token.

**SEC-9. Disk use is capped, and nothing is kept after delivery.**
- a. As `SPD-3.a` and `SPD-3.b`.

## Look and voice

**DSN-1. The interface follows `docs/design/standards.md`.** `live`
- a. Colours, type and sizes come from tokens only. The standards check fails otherwise.
- b. All text reaches a 4.5:1 contrast. Every control works by keyboard, has a name and is at least 44 px high.
- c. With reduced motion on, nothing moves.
- d. The panel works at 320 px wide.

## Later, not in this release

Desktop apps on macOS and Windows, suggestions on what to explore next, problems you did not mention, duplicates,
recheck after a fix, shared sessions, coverage reports, mobile apps, languages other than English.
