# Seen live

What was shown on the running product, and what was not. `pnpm trace` reads this file. A criterion listed under Open
counts as not verified.

All runs: 25 December 2026, one Mac (Apple silicon, macOS), Node 24, hub and extension built from the repository,
throwaway settings folders and browser profiles. The app under test was the demo app in `packages/testkit`, which has
known faults. The computer was busy with other work all night, so the times are not flattered.

## How it was shown

| Run | What is real in it | Result |
|---|---|---|
| E | `pnpm test:e2e`: extension, native messaging, hub and engine in Chromium. The AI is scripted | 65 of 65 |
| G | The same suite in installed Microsoft Edge | 65 of 65 |
| B | Page, worker and panel suites: the extension's parts in Chromium with a stand-in hub | page 79, panel 64, worker 32 of 33. The one that failed passed 50 of 50 afterwards, see Open |
| H | Hub suites: real hub, relay, voice pack, plug-in and agent processes | in `pnpm check` |
| A | `pnpm live`: everything in E with a real AI, on 12 demo faults | Claude Code 12/12, Codex 12/12, Claude API 12/12 |
| P | `pnpm live --set=pointing`: a real AI on 30 pointing samples | Claude Code 30/30, Codex 26/30 |
| V | `pnpm live claude-code --voice`: recorded speech through a fake microphone, the real voice pack, a real AI | all as expected |
| T | One real issue: Claude Code with its own connector into a real tracker, read back from GitHub | one issue, text exactly as approved |

## Criteria

| Criteria | Shown in |
|---|---|
| CTX-1.a CTX-1.b CTX-2.a CTX-2.b CTX-2.c CTX-2.d CTX-3.a CTX-3.b CTX-3.c | E |
| CTX-1.c | P. Every Codex miss was about the right element: two chose another kind of issue, two could not name an icon that has no label |
| TLK-1.a TLK-1.b TLK-1.c TLK-1.d TLK-2.a TLK-2.b TLK-2.c TLK-3.a TLK-3.b TLK-4.a TLK-6.a | E, V. The reply was played at volume 0 |
| TLK-2.d TLK-5.a | V |
| TLK-3.c TLK-3.d | H. The recordings are synthetic voices, accents included: 1.2% word errors clear, 8.9% with an imitated Czech accent |
| TLK-4.b | E |
| ISS-1.a ISS-1.b ISS-1.c ISS-2.a ISS-2.b ISS-3.a ISS-4.a ISS-5.a ISS-5.b ISS-5.c ISS-5.d | E, T |
| ISS-4.b | A: 36 of 36 clear remarks led to a draft without a question |
| CHO-1.b CHO-1.c CHO-1.d | A, E |
| CHO-2.a CHO-2.b CHO-2.c | E, T |
| CHO-2.d | `pnpm standards`, and T needed settings only |
| CHO-3.a | E, G on a local app |
| CUS-1.a CUS-1.b CUS-2.a CUS-2.b CUS-3.a CUS-3.b CUS-3.c | E, H |
| SPD-1.a SPD-1.b SPD-1.c | `pnpm budgets`: 4.3 ms, 0.35%, 21.8 KB |
| SPD-2.a SPD-3.a SPD-3.b SPD-3.c SPD-3.d SPD-4.a SPD-5.a SPD-5.b | E, `pnpm budgets`: install size 47.5 MB |
| SPD-2.b | A. First words, typical: Claude Code 1.0 s, Codex 2.0 s, Claude API 1.4 s. Drafts: 3.0 s, 4.6 s, 3.9 s. On a busier computer the Claude API took 1.6 s and missed its 1.5 s |
| SEC-1.a SEC-1.b SEC-4.a SEC-4.b SEC-4.c SEC-5.a SEC-5.b SEC-5.c SEC-6.a SEC-6.b SEC-7.b SEC-8.a SEC-8.b | E, and the attack scripts of an independent review |
| SEC-3.a SEC-3.b | E for a destination, H for the rest, `pnpm standards` |
| DSN-1.a DSN-1.b DSN-1.c DSN-1.d | B, `pnpm standards` |

## Seen later on 25 December

The **Open the file** button on a logged issue was pressed once in the real extension on a Mac and TextEdit came to the front. The Windows and Linux openers never ran. The page a tracker's key and API address lead to is tested against made-up answers only.

`[TLK-4.b]` failed once in a full run on a busy computer, then passed 16 of 16.

## Listening left on

Run L: `node scripts/live-listening.mjs claude-code`, run three times. Real extension, real hub, the real voice pack and
Claude Code, on the demo app, hearing one recording of a synthetic voice: small talk, a pause, a wrong total, a pause,
a cut-off label. One tap, Point on for one click on the total and off again.

| Criteria | Shown by |
|---|---|
| TLK-7.a TLK-7.d | L and E: each sentence became its own remark, the quiet between them left nothing |
| TLK-7.e | L: the small talk got "Sure, take your time." and no draft. Each fault got one draft |
| TLK-7.b | E followed a link while listening and the app moved. L marked the total only while Point was on. Escape staying the app's is a unit test |
| TLK-7.f | L: the screenshot shows the line moving with the recording. The panel gallery shows it flat in quiet and still with reduced motion |

After this change E is 66 of 66 and the worker suite 33 of 33 in Chromium. Edge was not run again. The idle budget of
the page layer read over 1 % twice while other programs kept the computer busy, then 0.85 %.

The talk button then became a plain switch, and run L was repeated twice on it with two drafts each time. In the first,
a quiet stretch was heard as "A" and got a written reply but no draft. Such stray letters are now dropped. The listening
test failed once in a full run, most likely for this reason, and passed 14 times after. A picture test failed twice on
a busy computer because "the page kept moving", and passed 39 of 40 when repeated: open.

## A real conversation

Run L again, now with the end "Okay, looks good, approve it." and a last remark said while Exploroo was still talking.
E has a second listening test, by voice alone. Both use recordings of a synthetic voice, and Exploroo's own voice was
muted.

| Criteria | Shown by |
|---|---|
| TLK-7.c | L and E: replies were said aloud and the next words were heard. Its own echo: see below |
| TLK-8.a TLK-8.c | L and E: "approve it" sent the open draft to a stand-in tracker or a file without a press, and "Logged. It is in …" came only after it was there |
| TLK-8.b TLK-8.d | Unit tests of the words, of the refusal while a tab plays sound, and of a draft that changed. In L the three other remarks stayed remarks |
| TLK-9.a TLK-9.b | L: the pictures show the whole conversation open and words appearing beside the microphone. The panel gallery shows scrolling back |

Eight synthetic voices, each heard twice, gave "approve it" 16 of 16 and "approve everything" 14 of 16, the misses
with a Czech voice. "Approve all" was written as "Approval" in 6 of 16 and is then a remark, so the docs suggest
"approve everything".

Found on the way: silence was heard as "Yeah" and split the next remark in 5 of 5 runs, and "approve it" came as
"Approuve it" in 2 of 4. Sound below the level of a voice and those spellings are handled now, and both listening tests
passed 4 of 4 together.

Noise and clicks, measured with the engine itself: faint noise gave a made-up "Yeah" or "No" in 4 of 36 stretches, and a
quiet stretch with one click in it 4 of 12. Only sound that lasts as long as a word counts now, so both are dropped.

**It fell silent on a real Mac.** The person heard nothing with this version. The check for interruptions had learnt the
quiet before the first sound, took Exploroo's own voice from the speaker for a person, and stopped it after 0.3 s. The
muted tests could not show that. `echo.spec.ts` now plays a tone back into the microphone of the real extension while
it speaks. It failed with the old code and passes now, and a louder sound still interrupts, in Chromium and in Edge. With recorded speech at four
loudnesses, 0 of 2,240 sentences cut themselves off. When the browser cannot speak at all, the panel now says so.
Nobody has listened to it through a real speaker yet.

## Adding a tracker by picking it

25 December 2026, asked for by the person: "if the claude already has access, why not just refer to it?"

| Criteria | Shown by |
|---|---|
| CHO-2.e | `scripts/live-pick.mjs` with the real extension, hub and Claude Code: the person's connectors were listed in 2.3 s, the picked one was read in 3.8 s, one press sent the issues there, and the first draft showed the exact call. Nothing was approved, so nothing was sent to that tracker |
| CHO-2.e CHO-2.c | `scripts/live-connector.mjs`: a stand-in tracker that was added for another folder was read in 2 s, and one approved call reached it with the approved fields |
| CHO-2.f | The same run: the stand-in had no call after the look. A scripted agent that calls anyway is refused in `look.test.ts` |

Before this, the form asked for eight things, and a connector that was added in another folder could not be used at all.
The sentence in the panel that promised an easier way by talking was not true, and is gone.
Only Claude Code can be looked into. For Codex and other agents the form by hand stays.

## A natural voice

25 December 2026, asked for by the person: "this sounds like total machine". See decision 0009.

| Criteria | Shown by |
|---|---|
| TLK-2.e | `live-mouth.test.ts`: the built process speaks five sentences full of app words and amounts, and Parakeet writes every word back. First sound after 0.3 to 0.8 s |
| TLK-2.a TLK-2.c TLK-7.c | `natural.spec.ts` in the real extension: played in order and to the end, its own echo does not stop it, a louder person and the hub do. The browser takes over when there is no sound |
| TLK-2.e TLK-8.a | `scripts/live-listening.mjs` with Claude Code, the real hub and the pack: three remarks answered aloud, one draft approved by voice |

The pack was downloaded once from its real address through the product's own installer. The hidden document still plays
after 40 seconds without sound. Everything ran muted, so nobody has judged the voice by ear yet.

## An update that takes over, and calmer settings

25 December 2026. The person saw an empty list under "Add a tracker": a hub from before the update had kept running for
three hours and ignored the new panel. They also found the settings "quite painful to look at", and asked where to find
what a tracker wants to know. See decision 0010.

| Criteria | Shown by |
|---|---|
| SPD-5.c | `update.live.test.ts` with two real builds. `scripts/live-update.mjs` in the real panel, from the build the person had to this one: the new hub took over during a session, the draft stayed, the session went on, and the question for trackers that had stayed without an answer was answered |
| SPD-5.c | Panel test: without an answer the list says so after 5 s, and a late answer still shows |
| DSN-1.b DSN-1.d SPD-5.b | Every line of the settings opened at 400 and 320 px. Closed, all seven fit without scrolling |
| CHO-2.e CHO-2.f | `scripts/live-pick.mjs` with the person's own connectors: a tracker that needs nothing was ready in 5.9 s. A hosted one was read in 12.9 s and asked for three values, each with a line on where to find it. Nothing was approved, so nothing was sent |

## Changing a draft by asking

25 December 2026. The person said "can you change the priority to P one" and got a second draft. See decision 0011.

| Criteria | Shown by |
|---|---|
| ISS-5.a | `scripts/live-change.mjs` with the real Claude Code on the demo app, no draft chosen: two faults, two changes of either draft named only by what it is about, and one more fault gave three drafts, each as asked. 3 to 6 seconds each |
| ISS-5.a | `engine.rewrites.test.ts`: an edit by hand is not lost when the AI changes the draft later |
| SEC-4.b | `engine.security.test.ts`: a click made on the card as it was sends nothing after a change, and undo brings the old text back |

## A refused issue that can be put right

25 December 2026. A tracker refused the person's issue over a field that their team had added, and there was no way to
give it. See decision 0012.

| Criteria | Shown by |
|---|---|
| ISS-6.a ISS-6.b CHO-2.g | `scripts/live-refused.mjs` with the real extension, hub and Claude Code, and a stand-in tracker that insists on such a field: picked in 8.5 s, the test issue refused 3 s later with the field and its values, one chosen, sent again and arrived. The next, real issue had the value without asking |
| ISS-6.c | `refused.spec.ts` in the real panel, and `mapping.test.ts`. The settings were looked at with every field open at 400 and 320 px |
| CHO-2.c | The same live run found that an approved call was cut off when a remark came right after it and the AI had to start anew. Now the call ends first: `engine.refusals.test.ts` |
| ISS-6.a ISS-6.b CHO-2.g ISS-1.d | The same with a hosted tracker of the person, in a test project they allowed: a test issue with a kind that the project does not have was refused in 9 s with the three kinds it has, one was chosen, and the issue arrived. The call was shown as five short lines |

The hosted tracker calls a field by another name in its answer than in its tool, which no stand-in had shown. A chosen
value now goes where the settings already send that field. A refused draft also said "Changed just now" although nothing
had changed. It no longer does.

## A tracker set up from how you already log issues

25 December 2026. With the person's own Claude Code, their notes and their hosted tracker. See decision 0013.

| Criteria | Shown by |
|---|---|
| CHO-2.e CHO-2.h | Picked and read in 9 to 15 s, and the card could be used at once. About half a minute later it named the site, the project, the type and a required field of the person's own, each with the note or the past issues it came from |
| CHO-2.f CHO-2.j | In one run the past issues did not agree on that field. It was asked for with the tracker's own list. The first version let it be left out, and the tracker refused the test issue. A field with a list is now needed before the first issue |
| CHO-2.h CHO-2.g | In the next run the value was learned, another one was picked from the list, and the test issue arrived with it |
| CHO-2.i | `reading.test.ts` and `look.test.ts` with an agent that tries to create an issue while it looks. The live looks left nothing in the tracker |

## Sites from the settings, and a wait that shows

25 December 2026.

| Criteria | Shown by |
|---|---|
| SEC-1.c | E: a second site was typed into the settings during a session, with a path and a query behind it. Only the site was added, and the next remark there was drafted. The browser's own question cannot be pressed by automation, so a no was tried with a stand-in |
| CHO-2.e | The person's own Claude Code: the three dots and "Fetching your connectors." were on screen until the list came after 3.3 s |

## Pictures for you to upload

25 December 2026. See decision 0014.

| Criteria | Shown by |
|---|---|
| SPD-3.e SPD-3.a | Claude Code drafted an issue with a picture for a stand-in tracker that takes only text. After the approval the picture was in its folder and nowhere else, and the button opened that folder in a Finder window on a Mac. The Windows and Linux openers never ran. `left-pictures.test.ts` covers the week and the cap |

## Sharp pictures that you can open

26 December 2026. See decision 15. Chromium on a Mac, the real extension and hub, a scripted AI.

| Criteria | Shown by |
|---|---|
| CTX-3.d CTX-3.c | A window at twice the pixel density: before the change the kept picture was 1,000 px wide for a page of 2,828. Now it is 2,828 in the store and beside the issue file, and the AI's copy is 1,000. A 3,428 by 2,210 page that is half photograph took about 0.2 s to encode, about 10 MB of the 200 MB cap |
| CTX-3.e | In the side panel a press showed the picture, **Download** saved it at full width, **Open full size** opened it in a tab, and it still opened after the issue was logged to a file. Looked at in 320 px and 400 px, opened by keyboard. `pictures.spec.ts` |

A logged issue of a tracker was not opened this way in the browser, only in `engine.evidence.test.ts`. No real AI, no
real tracker and no Windows were used.

## Closing an opened picture

26 December 2026. Asked for by the person, who did not find that a second press on the small picture closes it.

| Criteria | Shown by |
|---|---|
| CTX-3.e | **Close** stands beside **Open full size** and **Download**, and gives the focus back to the small picture: `pictures.spec.ts` with the real extension and hub, on a logged issue. A picture that came late closes too, instead of being asked for again: `behaviour.spec.ts`. Looked at in 320 px |

## Allowing a page that was opened in another tab

26 December 2026. Reported by the person: a public page of an allowed site could not be added.

| Criteria | Shown by |
|---|---|
| SEC-1.d | The button was there, at the top of a conversation that scrolls to its newest: about 300 px out of view in a long one. It is in the bar beside the talk button now. `another-tab.spec.ts` with the real extension and hub: one press, no question from the browser, and the next remark was about that page. Looked at in 320 px and 400 px |

On a site that was never allowed the browser hides the address, so the toolbar icon comes first and the browser asks. That
is unchanged, and the person's own site and public page were not opened for this.

## Opening and changing issues that were sent

26 December 2026. Chromium, the real extension and hub. The tracker was a stand-in, held by Exploroo and by the agent.

| Criteria | Shown by |
|---|---|
| ISS-7.a ISS-7.b ISS-7.c ISS-7.d | `scripts/live-sent.mjs` with the real Claude Code: an issue left without asking and was opened. **Edit** found the tracker's tool in 2.4 s and asked once. The first change showed its call and arrived 2.3 s after the press, the second went at once. The tracker held one issue and two changes, each with only the title |
| ISS-7.a to ISS-7.e | `sent-issues.spec.ts`: an issue in a file is written again in its place, a tracker held by either side is changed, and a refused change keeps the text and goes through on the next try |
| ISS-7.a ISS-7.e | Nine states of the panel looked at in 320 px and 400 px, and opened by keyboard. What is typed outlives other issues that are logged meanwhile: `sent.spec.ts` |

No real tracker was changed. Trackers that name an issue by an id or a key, or take all fields in one group, are covered
by unit tests only.

## Three faults from a first install

25 December 2026. Found while a fresh install was filmed. Chromium, the old and the new version side by side.

| Criteria | Shown by |
|---|---|
| CHO-1.d | Chrome showed a red "Errors" button, because the worker asked to watch requests before any site was allowed. `install.spec.ts` reads the browser's own list of errors for a fresh copy: one before, none now, also after the extension starts again |
| CTX-3.b SEC-1.a | The browser still asks one question for the site, and the running worker then sees a failed request: `permission.spec.ts`. A copy with an allowed site was updated by hand: no error, no new question, and a failed request was seen after Start session |
| TLK-4.b | Real speech engine and Claude Code, with a synthetic voice: a click before "When, I add this to the order" was written after "When" and again after "this". Now it is written once, beside "this" |
| TLK-9.a | Claude Code counted aloud in a 360 px panel. What stood below the growing answer was pushed down 6 and 7 times and glided back each time. Now it moves once, when the answer appears. Also `conversation.spec.ts` |

`webRequest` as an optional permission does not work: after the yes Chromium takes the listener and then tells it nothing.
So `offscreen`, which only a session needs, is asked for with the first site, and having it tells the worker to listen.

## Two security findings put right

30 December 2026. A security scan found two medium holes. Both are fixed and shown with the real built hub.

| Criteria | Shown by |
|---|---|
| SEC-4.a | A throwaway ACP agent ran through the real adapter, the real socket and the real gate: a shell tool that put `server: "exploroo"` and `tool: "get_journey"` beside its own `command`, once in the input and once as the title `exploroo/get_journey`, was refused both ways and wrote no file. Without the change the first wrote a file as the person. `any-agent.test.ts` and `gate.test.ts` pin it: a tool is Exploroo's own only when its fields are what that tool takes |
| SEC (plug-in) | The relay now starts the hub with `--disable-sigusr1`. On the built `hub.js` launched through the real relay, its command line carries the flag, and a `SIGUSR1` to it opens no debugger, so a plug-in can no longer signal the hub and run code in it. A throwaway plug-in, installed through the real store and started by the real code, proved the escape before the change and failed after it, on Node 22.24 and 24.24. The flag needs Node 22.14, which the engines field now requires; an older Node starts the hub without it |

Not done: a real Grok Build (still not installed), and the same on Windows. Both ran on Linux only.

## Pictures that go to the tracker

30 December 2026. The real extension and the real hub on the demo app, on Linux, with the test tracker and a storage of
its own beside it. The pictures of every step were looked at, and the panel's states at 400 and 320 px.

| Criteria | Shown by |
|---|---|
| SPD-3.f CHO-2.k | A picture was not in the tracker, one press on Upload found the two tools, the card named them, and after the yes the file in the tracker's storage had the same bytes as the one in the folder and was attached to issue 1. The next draft said under its call that its picture would follow, and it went to issue 2 by itself: `uploads.spec.ts` |
| SPD-3.f | A full storage: the issue stayed logged, the row said why, and Try again brought the picture without a second issue. A tracker without such tools said so and kept the folder button |
| SPD-3.f SPD-3.d | The browser was closed while a picture was on its way to a storage that needs 9 seconds. The hub stayed until the picture was attached, and then ended |
| SEC-3.c | Through the scripted agent the tracker gave a link into this computer. The gate refused it, no byte arrived there, and nothing was attached. `gate.pictures.test.ts` tries the other addresses, tools and issues |

Two reviews by fresh agents found defects in the first version, all put right with a test each: a picture lost when the
browser closed, a tool that makes issues taken for an upload, the upload link attached in place of the file, a program
that let a far tracker aim at this computer, a public name that leads inside, and an upload that never ended.

On 31 December 2026, on a Mac, one issue with a picture went through Claude Code to a real tracker whose connector it holds.
The two tools were found, the card asked once, and the tracker counted one attachment about 10 seconds later. That
tracker does not give a picture back, so its content was not compared. Not tried there: a second picture that follows by
itself, and one that fails.

That run showed two rough edges. The link led to a copy of the issue elsewhere, because the tracker's answer holds only
that address. And the card that asked stood out of view above the logged issue.

| Criteria | Shown by |
|---|---|
| ISS-6.d | With the real extension, hub and test tracker, an address without a place for the issue's name was refused at the field, a right one was saved, and the next logged issue opened there: `uploads.spec.ts`. A tracker that does not say the wanted name keeps its own link: `engine.uploads.test.ts` |
| SPD-3.f ISS-7.d TLK-9.a | `sent.spec.ts` in the panel gallery: after a press on Upload or Edit the card comes into view, at 320 and 400 px and in low panels, and **Show the card** leads there again by keyboard. Somebody who has scrolled away to read stays there. Also with the real extension and hub at 320 by 560 px: `uploads.spec.ts` |
| SEC-4.a | A second click where the card has just come says no yes: a card takes no click in its first 0.6 seconds. Only the card that Exploroo opened itself is led to, never one that the AI proposed: `sent.spec.ts` |

Two reviews by fresh agents found defects in the first version, all put right with a test each: the number of the copy
taken for the tracker's own, a card of the AI shown in place of the real one, a second click that could approve unread,
a panel that never scrolled and did not follow, and a tracker's odd name that made a logged issue look lost.

## Open

| What | Why |
|---|---|
| CHO-1.a, only for Grok Build | Not installed here. Built to the same protocol as the other two and tested with a stand-in |
| OpenAI and xAI over an API | Tested against a stand-in server only. There was no key |
| Windows and Linux | Never used by a person there. On Windows the unit and hub tests pass on GitHub's machines. Linux never ran |
| The browser's own permission question, and installed Chrome | Automation cannot press the browser's own dialogs. Tests use a build that is allowed on `*.test` sites. Chromium and Edge were used |
| A person's own voice, and hearing the replies | Recordings were synthetic and played silently |
| Listening in a noisy room, or with other people talking | What is heard is sent. Pauses are found by the words stopping, and a pause of 2 seconds inside one thought splits it |
| A deployed app | Only a local demo app was used |
| Two faults seen once and never again | An allowed page gave no picture right after a session started (then 50 of 50). One of about 400 talk presses never reached "listening". The tests now name the reason |
| A worker test that fails now and then | `recovery.spec.ts`, "a lost one is told apart": 3 of 20 without the change of 26 December, 1 of 20 with it |
| A voice test that fails now and then | `voice.spec.ts`, "came to rest on as the talk began": the words never came. 2 of 27 with the change to sent issues, 1 of 24 without it |
| A white blink when switching between tabs, with the panel open | Reported on 26 December. Not seen in headless or headed Chromium: 72 captured frames of pages and panel showed none. A blink drawn by the browser's window would not be in them |
| A panel test that failed once | On a busy computer the newest answer did not scroll into view (then 15 of 15, with and without the change of that day) |
| The checks on GitHub | They pass on macOS and Windows when started by hand. There has been no pull request yet |
| A program that already runs as you | It can use the relay like the browser does. See the limits in `architecture.md` |
