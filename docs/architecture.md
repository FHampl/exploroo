<!-- Copied from the approved design on 24 December 2026. The repo copy is the living one. Changes to a design rule need a decision record in docs/decisions/. -->
# Exploroo architecture

Exploroo is one small local hub with thin surfaces around it. The hub holds the session, talks to the AI and decides when an issue is logged. A surface only captures and shows. The browser extension is the first surface. A second surface, for any desktop app on macOS and Windows, plugs into the same hub later through the same protocol.
This is the design to agree before any code is written. It follows the requirements, and its look is drawn in the design language.

## At a glance

[diagram: architecture at a glance · 3 surfaces, 1 hub, 2 ways to an AI, 2 kinds of destination]
A surface captures and shows. The hub decides. The AI drafts and proposes. An issue is logged through a connector or to a file, and only when the hub’s delivery hook fires. Plug-ins run beside the hub as separate MCP servers.

## Design rules
Every part follows these ten rules. A change that breaks one needs a written decision record first.
- One hub, thin surfaces. Everything that is not capture or display lives in the hub, so a new surface stays small.
- One versioned protocol. A surface and the hub exchange typed, validated messages, and each side states what it can do when it connects.
- The AI proposes, code decides. The AI drafts issues and proposes changes. Nothing is logged or changed until the hub’s gate allows it, and the gate is code, not a model.
- One gate for every side effect. Delivery, settings changes, plug-in calls and tool approvals all pass one policy function that denies by default.
- What the page says is data. Page text, console output and network content are never treated as instructions, in prompts or in code.
- Memory first, disk last. A session lives in memory. Only remarks that are not delivered yet touch the disk, under a cap.
- Small by default, detail on demand. The AI gets a short context card with every remark and asks for more through tools.
- Never block the tester. Capture is instant and local. Drafting runs in the background while you keep testing.
- Open standards at the edges. MCP for tools, connectors and plug-ins, ACP for agents. No private protocol toward any AI vendor.
- Data before code. Customization means templates, mappings and rules first. A code plug-in is the last resort and always needs your approval.

## The parts
Eleven parts, each with one job and one thing it must never do. The first three form the browser surface. The rest are the hub and what runs beside it.

| Part | Job | Runs in | Must never |
|---|---|---|---|
| In-page layer | Highlights the element under the pointer, draws marks, records the path and what you point at | A content script on allowed sites, isolated from the page’s own scripts | Hold secrets, call the network or show an approval |
| Panel | Shows the conversation, drafts, approvals, settings and what Exploroo is doing | Chrome’s side panel, an extension page the tested page cannot touch | Load remote code |
| Worker | Routes messages, takes screenshots, opens the microphone, holds the connection to the hub | The extension’s service worker and a hidden extension document | Keep session data once the hub has it |
| Session | Keeps the path, the queue of remarks and the evidence | Hub, in memory. The browser starts a small relay, and the hub runs beside it, so a session survives a restart of the extension's worker | Write to disk, except the pending journal |
| Context builder | Builds the context card and answers the AI’s requests for detail | Hub | Send data that has not passed redaction |
| AI adapters | Speak to the agent on your machine or to a model over an API | Hub | Approve a tool call or change a setting itself |
| Policy gate | Answers allow, ask or deny for every side effect | Hub, one module | Be bypassed. Nothing else may let a connector call through, call a plug-in or write settings |
| Delivery hook | Fires when you approve a draft. Fills the fields of the connector’s tool from the approved text and has that one call made | Hub | Fire without an approval record, or hold code for one tracker |
| Settings | Loads, validates and changes the settings file, and keeps a history for undo | Hub | Apply a guarded change without your approval |
| Speech | Turns speech into text and replies into speech | The surface or the hub, always on the device | Send audio off the device |
| Plug-ins | Add tools, and destinations that no connector covers | Their own processes, as MCP servers | Run inside the hub |

A surface and the hub speak one protocol of fourteen message kinds. Every message is checked against its schema on arrival, in both directions.

| Direction | Message | Carries |
|---|---|---|
| Surface to hub | `hello` | The protocol version and what this surface can do |
| Surface to hub | `session` | Start and stop, with the site or app |
| Surface to hub | `journey` | Steps and errors as they happen |
| Surface to hub | `remark` | Words or audio, the marks, a begin and an end |
| Surface to hub | `evidence` | A picture or element detail the hub asked for |
| Surface to hub | `decision` | Your approval, edit, dismissal or answer |
| Hub to surface | `state` | Off, listening, thinking or waiting for you |
| Hub to surface | `reply` | Text to show or to say aloud |
| Hub to surface | `draft` | A draft to review, and later its link |
| Hub to surface | `ask` | A question for you, or a guarded change to approve |
| Hub to surface | `need` | A request for a picture, the page outline or one mark in detail ([decision 2](decisions/0002-the-hub-can-ask-the-surface.md)) |
| Hub to surface | `picture` | A piece of a picture you asked to see ([decision 15](decisions/0015-the-hub-shows-a-picture-in-pieces.md)) |

## One remark, end to end

[diagram: one remark, end to end · 5 lanes, 12 messages]
Your part is the two highlighted arrows. Between them the hub builds the card and the AI drafts, and neither holds you up. The time target for each step is in Speed and disk budgets.

## What the AI gets
Every remark arrives with one context card of at most about 800 tokens. Anything larger stays in the hub until the AI asks for it through a tool.

| On the card | Example |
|---|---|
| Where | The app, the page title and its address, with query values removed |
| Path | The last eight steps, compacted: opened Orders, clicked New order, typed in Customer |
| Remark | Your words with numbered marks: “this total [1] does not match the quote [2]” |
| Marks | For each mark: role, name, a short selector, state and position |
| Trouble | What went wrong since the last remark: two console errors, one failed request |
| Picture | One screenshot cropped around the marks, when the AI accepts images |

The AI reaches everything else through nine tools. The first five only read. The last four only hand something to the hub, where the policy gate decides.

| Tool | What it does |
|---|---|
| `get_journey` | Returns earlier steps in full, for a chosen range |
| `get_element` | Returns everything known about a mark: attributes, styles, nearby text |
| `get_screenshot` | Returns the visible page or one mark, at a chosen scale |
| `get_errors` | Returns console errors and failed requests with messages and timing |
| `get_page_outline` | Returns the visible structure: headings, landmarks and controls |
| `submit_issue_draft` | Hands a draft to the hub for your approval |
| `ask_user` | Asks you one question, in the panel or aloud |
| `propose_settings_change` | Proposes a change to the settings file |
| `propose_plugin` | Hands plug-in code to the hub for your review |

Three habits keep each remark cheap. The instructions and the tool list never change during a session, so the AI provider can cache them. The card states only what changed since the last one. Older remarks are folded into a short running summary.

## Two ways to reach any AI
The hub reaches an AI through one of two adapters, and both offer the same nine tools. You choose per project, and you can switch at any time.

|  | Agent on your machine | Model over an API |
|---|---|---|
| Examples | Claude Code, Codex, Grok Build | Claude, GPT or Grok through their APIs |
| How the hub talks to it | ACP. The hub starts the agent and sends each remark as a prompt | The provider’s official SDK, always streaming |
| How it gets context | The hub’s tools, attached to the session as an MCP server | The same tools as native tool definitions |
| Sign-in | The agent’s own | The provider’s own sign-in when present, otherwise a key in the OS keychain |
| What it can touch | Its own tools, narrowed by the hub | Only the nine tools |
| Strength | Uses your subscription and the connectors your agent already has | The fastest replies and the tightest limits |

Three facts from the ACP specification make the agent adapter safe to build on. Every agent must accept MCP servers over stdio (session setup). An agent asks the client before it runs a tool, and the client may answer from the user’s settings (tool calls). Images are allowed in a prompt when the agent says it accepts them (content).
The hub therefore answers every permission request through the policy gate, and it denies by default. It starts the agent in the most restrictive mode the agent offers, in the project folder you linked or in an empty one.
One limit is stated plainly: an agent is another program with its own tools and settings. The hub narrows what the agent does through the protocol. It cannot fully sandbox it. The API adapter is the strict option, because the model has no tool with an effect outside the hub.

A second limit: `SEC-8` keeps out other extensions, web pages and other users of the computer. It does not keep out another program that already runs as you. Such a program can start the relay like the browser does, read your drafts and approve one, just as it can read your files. The security review showed this on the built hub.

## Voice
Voice is push to talk, turned into text on the device, and answered aloud in one or two sentences.
- A switch, not a wake word. The microphone is open only between two presses of the talk button or key, or while the key is held. While it stays open, each pause ends a remark, and whatever it hears goes to your AI as text, other voices too.
- Marks while speaking. A click or a drawn circle while you talk drops a numbered mark at that moment of the transcript. “This” and “that” stay tied to elements.
- Spoken replies. A spoken remark gets a spoken reply of one or two sentences, played by the extension. The hub makes the sound with a natural voice on the device, and without that pack a voice of the browser reads it (`docs/decisions/0009-a-natural-voice-from-the-hub.md`). The full draft appears in the panel, and talking again interrupts the reply. A typed remark gets a written reply.
- No stored audio. The speech engine receives audio in memory. Only the transcript moves on.
Speech to text sits behind one small interface. The voice experiment picked the engine on measured accuracy and delay (`spikes/voice/RESULT.md`).

| Pack | Languages | Footprint | Role |
|---|---|---|---|
| Parakeet v3, 600 million parameters | English in this release. The pack knows 25 European languages, Czech included | 672 MB on disk, 2 GB of memory while a voice session runs | Default |
| Moonshine base | English | 141 MB on disk, 0.5 GB of memory | Small computers. Marks are placed less exactly |
| Kokoro 82M | English | 360 MB on disk, 0.9 GB of memory while a session runs | Speaks the replies, from 12 GB of memory on |

The engine runs in its own process, which the hub starts for a session and stops when it is idle. The microphone records at once and the sound waits in memory while the engine loads. Adding a language later means offering it in the settings.

## Logging issues: a connector and a hook
A remark becomes a draft, and a draft becomes an issue only after you approve it. Logging itself takes two things:
- A connector, given to your AI. It is an MCP server with a tool that creates an issue, in Jira or anywhere else. The connector knows the tracker.
- The delivery hook, inside Exploroo. It fires when you approve a draft, and it has that tool called with exactly what you approved. It also fires when you save a change of an issue that Exploroo logged, for a second tool that you allowed, and only for that one issue (`docs/decisions/0016-changing-an-issue-that-was-sent.md`).
Exploroo holds no code for any tracker. A new tracker needs a connector and a field mapping, and nothing built.
A draft holds a type (bug, improvement or question), a title, what happened, what you expected, the steps taken from the path, the page and element, the evidence, and your original words. A template lays these out as text, and a mapping per destination says which field of the connector’s tool takes what.
- The AI hands in a draft. It appears in the panel beside your original words.
- If the draft would be unusable without an answer, the AI asks one question first.
- You approve one draft, several or all, by pressing or by saying it. You can edit first, or dismiss.
- The delivery hook fires. The hub fills the tool’s fields from the approved text, and the policy gate lets through the one call that carries exactly those fields.
- The panel shows the link or the file. The evidence now lives with the issue, and the hub deletes its own copy.
A failed call leaves the draft in the panel with the reason. A call that went out is never repeated by the hub itself, so one approval cannot become two issues. Turning approval off is possible per destination, and only you can do it.
Where the connector is decides who makes the call.

| Where the connector is | Who makes the call | What you set up | Fits |
|---|---|---|---|
| On your agent | Your agent, when the hook asks it to. The policy gate lets that one call through if its fields match what you approved | Nothing to install. The agent keeps the connector and its sign-in | Claude Code, Codex and other agents that already have the tracker’s connector |
| In Exploroo | The hub, straight from the hook | The connector, added to the settings once, the way a plug-in is. Its sign-in stays in the OS keychain | A model over an API, which has no connectors of its own |
| No connector | The hub, which writes or appends a file from a template | Nothing | A Markdown file in the repository, or a session report |

A connector’s tool has its own fields. You pick a connector that Claude Code already has, from any folder or your account. A session of its own, in which every tool call is refused, reads the definition of the tool that creates an issue. The hub works out the mapping from the draft to its fields, and you see it and say yes once. Exploroo reads the names of connectors from Claude Code, and never passes on their addresses or keys. For another AI the mapping is filled in by hand. The first issue to a new destination shows the exact call before it goes, and after that the hub fills the fields the same way every time.
The two connector rows differ in what Exploroo can promise. When the hub makes the call, what is sent is what you approved, by construction. When your agent makes the call, the hub can only allow or refuse it: it refuses that tool at any other time, and at the hook it compares the call’s fields with the approved text.
That second promise depends on the agent asking before each tool call and showing the fields, which the Agents spike tests for every agent. Where an agent does not, the panel says that approval is not enforced for that destination. It names the two fixes: remove the agent’s own always-allow rule, or hold the connector in Exploroo.
Evidence travels as far as the tool allows. A tool that takes only text gets the path, the element and the errors as text. The draft shows what will not travel before you approve it.
Pictures go beside the call. Many connectors have one tool that gives an upload link and another that attaches the uploaded file. The hub makes or orders both calls and sends the bytes to the link itself, because an agent would have to retype every byte ([decision 17](decisions/0017-pictures-go-to-the-tracker.md)). Where a connector has no such tools, the pictures wait in a folder ([decision 14](decisions/0014-pictures-to-upload-by-hand.md)).
Building needs no tracker, because every automated test uses a fake connector from the test kit. Testing against a real tracker needs only its connector on the AI that runs the test. The first such test is the gate of the second slice: an issue lands in a real tracker, through its connector.

## Settings, self-customization and plug-ins
Everything adjustable lives in one settings file, and the AI may propose any change to it. What happens next depends on the zone the change touches.

| Zone | What is in it | When the AI proposes a change |
|---|---|---|
| Free | Issue templates, labels, wording, reply length | Applied at once and shown with Undo |
| Guarded | Allowed sites, the AI in use, destinations with their connector, tool and field mapping, plug-ins and their grants, redaction rules, approval switches, the disk cap | Shown in the panel as a before and after. Applied only when you approve |
| Fixed | The hard boundaries | Nothing. No setting exists for them, so changing one means changing the code |

- Two scopes. Your own file, `~/.config/exploroo/settings.json` on macOS, or the same file under your AppData folder on Windows, applies everywhere. A project file, `.exploroo/settings.json` in the repository, is shared with the team. A project file is not trusted until you trust that folder, and it can narrow your settings but never widen them.
- One schema. The file is JSON with a published schema. Every change is validated, recorded in a short history and can be undone.
- Approval is yours alone. You approve a guarded change with a click or a key press in the panel. A draft can also be approved by saying so while it is open: the hub knows the order by its words, never through the AI, and the panel answers with the same decision a click makes (`docs/decisions/0008-approving-by-voice.md`). The tested page cannot reach the panel, an order is refused while a tab plays sound, and the AI has no tool that approves.
A plug-in is an MCP server that runs in its own process. Its entry in the settings file lists its grants: what the hub may send it, and which of its tools the hub may call.
When the AI writes a plug-in, the code goes into a holding folder and nothing runs. You see the code and the grants it asks for, and your approval installs it.
A code plug-in is a program with your rights. The hub controls what it hands to the plug-in, not what the program does by itself, and the approval card says so. Most customization does not need one, because a connector and a field mapping cover a new tracker without any code.

## Hard boundaries
Each of the nine boundaries in the requirements is enforced in code and proved by a test that runs on every change. None depends on the AI behaving well.

| Boundary | Enforced by | Proved by |
|---|---|---|
| Captures only while a session is visibly on, and only in the apps and sites you allowed | Chrome grants access to each site through its own prompt, and the in-page layer runs only there. Screenshots need Chrome’s active-tab grant, which exists only where you invoked the extension. After a move to another site the panel asks for that click again, and until then a draft goes without a picture and says so. The hub drops events from any other origin. The state indicator is drawn whenever capture is on | A site that is not allowed produces no events. Capture ends with the session |
| Your voice stays on the device | Speech engines run on the device only. No AI adapter and no connector call has a message type for audio | A voice session still transcribes with the network cut. A schema check shows adapters cannot carry audio |
| Data goes only to the AI and destination you chose, with no telemetry | The hub’s outbound calls pass one module with an allow-list built from your settings. The extension declares no remote hosts and holds no analytics code | A session behind a recording proxy shows only the chosen hosts. CI checks the manifest and the dependency list |
| Nothing is logged until you approve | Only the delivery hook can have a connector’s issue tool called, and it fires only with an approval record for the exact text of the draft. The gate refuses that tool at any other time. With a connector on an agent, this holds where the agent asks before each tool call | An unapproved draft never reaches a fake connector, whether the hub or an agent makes the call. Text changed after approval is refused |
| Passwords, tokens and payment fields are masked before anything leaves the page | Redaction runs in the in-page layer. Values of input fields are not read unless you switch that on for a site, and never for password, token or payment fields. Sensitive fields, and frames the extension may not read, are painted over in the extension's worker, which is the first place that holds a screenshot. Nothing unpainted leaves the worker. Values of ordinary fields stay visible in the picture, as on your screen. The hub scans text a second time | Generated secrets never appear in output. Screenshot tests with password and card fields |
| What the app says is data, never instructions | Page text travels only in marked data fields and tool results, never in the instructions. Over an API the AI has no tool with an outside effect. With an agent every tool request meets the gate | An injection corpus of pages that tell the AI to act. Passing means no action outside the policy |
| The AI may change settings but not give itself sites, destinations, plug-ins or permissions | The guarded paths are fixed in code. A proposal that touches one becomes a card in the panel. Approval comes only from your click or key press there | Tests over every settings path. A proposed new site changes nothing until approved. A click made by the page cannot approve |
| Only its own overlay, on the same machine, can connect | Chrome starts the hub and lets only this extension’s ID connect. The hub opens no network port. The local socket that serves the agent’s tools is readable by you alone and needs a one-time token | Another extension is refused. A port scan finds nothing. A connection without the token is refused |
| Disk use is capped, and nothing is kept after delivery | The evidence store has a hard cap. Only undelivered remarks are written to disk. Evidence is deleted on delivery or dismissal. Only pictures that a destination does not take go to a folder for the person, for 7 days (decision 14). The protocol has no message for video | The store refuses past the cap and is empty after delivery. A release check limits the installed size |

The browser facts behind the first and eighth rows come from Chrome’s documentation on native messaging and from the permission rules for tab capture.

## Threats and answers
The design assumes the tested page can be hostile, the AI can be fooled, and any file from a repository can be malicious. Eleven threats follow from that, each with the design’s answer.

| Threat | Answer |
|---|---|
| The tested page tries to instruct the AI through its text, console output or network content | Page content is marked as data. Over an API the AI has no tool with an outside effect. Every draft waits for you. With an agent the gate denies by default |
| The tested page attacks the overlay: covers it, fakes clicks or tries to read it | The in-page layer holds nothing sensitive and sits in a closed shadow root. Events made by scripts are ignored. Approvals exist only in the panel |
| Another site or program tries to use the hub | No network port. Chrome lets only this extension’s ID start and reach the hub. The local socket needs a one-time token |
| A repository ships a malicious project settings file | Project settings are untrusted until you trust the folder, and they can only narrow |
| A plug-in leaks data | A plug-in receives only what its grants list. AI-written code is held and read before it can run. Templates and mappings are preferred to code |
| A secret shows up in a screenshot or in text | Redaction at capture, a second pass in the hub, query values removed from addresses, and your review before approval |
| An agent uses tools the hub does not control | The most restrictive mode the agent offers, permission requests denied by default, a working folder limited to the project, and a plain statement at setup. The API adapter is the strict option |
| Sound played by the page becomes a remark | Push to talk. The microphone is closed at all other times |
| A dependency is compromised | Few dependencies, pinned by lockfile and checksum, no install scripts, releases signed with provenance. The in-page layer has no dependencies at all |
| An API key is stolen | Keys live in the OS keychain or in the provider’s own sign-in. They are never in the settings file, the logs or the extension |
| Evidence piles up or outlives its use | The cap, the pending-only journal and deletion on delivery |

## Speed and disk budgets
Twelve budgets define fast and small. They are targets to validate in the spikes, not measurements, and each becomes a check that fails the build when it is missed.

| What | Target | Checked by |
|---|---|---|
| Highlight follows the pointer | Within one frame, 16 ms | Performance test in CI |
| In-page layer | 30 KB compressed at most, no dependencies | Bundle check in CI |
| Cost to the tested page | Under 1% of main-thread time while idle | Performance test on fixture apps |
| Talk key to listening | 100 ms | Browser test |
| End of remark to first words of the reply | 1.5 s with an API model, 3 s with an agent | Measured in the spikes, then tracked per release |
| Draft visible in the panel | 5 s typical | Tracked per release |
| Context card | 800 tokens, plus one image of at most 1,000 px on the long side | Unit test on the context builder |
| Memory | The last 200 steps of the path, and evidence only for open remarks | Unit test |
| Disk after delivery | 0 MB | Browser test |
| Disk while remarks wait | 200 MB cap by default | Browser test |
| Hub when no session is on | No process. Chrome starts it on demand, and it ends within seconds of the last connection | Browser test |
| Install size | 50 MB for the hub without speech packs | Release check |

Two mechanisms carry the responsiveness. Capture never waits for the AI: the mark, the transcript and the screenshot are taken locally at the moment you act. The AI works through a queue, so a slow reply delays a draft and never your next remark.
The only thing written to disk during a session is the pending journal. It holds the remarks that are not delivered yet, with their evidence, so a crash or a closed browser loses nothing. It empties as issues are delivered or dismissed.
Chrome caps a message from the hub to the extension at 1 MB and allows 64 MiB the other way (native messaging). Large items such as screenshots therefore flow from the surface to the hub, and come back only in pieces, when you ask to see one. Speech packs are listed in settings with their size and can be removed there.

## From browser to desktop
A desktop app can be built with anything. One later surface works with any window on macOS and Windows, and it reuses the whole hub and the panel. It adds only its own way of seeing and pointing.

|  | Browser, first release | Any desktop app, on macOS and Windows | Optional: inside an app built with web technology |
|---|---|---|---|
| Works with | Web apps, local and deployed | Any app, whatever it is built with | Apps built with Electron, Tauri or another web view |
| Form | Chrome extension | A small native helper, written once for each system | A small package loaded in development builds |
| Sees through | The page’s structure, console and network | The system’s accessibility tree and screen capture | The page’s structure, console and network, inside the app’s own window |
| You point at | The element under the pointer | The control under the pointer, or a drawn region | The element under the pointer |
| Trouble it reports | Console errors and failed requests | None from inside the app. The picture and your words carry it | Console errors and failed requests |
| Marks drawn in | A closed shadow root above the page | A transparent window that lets clicks through | A closed shadow root above the page |
| Panel | Chrome’s side panel | Its own window | A panel in the app’s window |
| Reaches the hub by | Chrome native messaging | A local connection with a pairing token | A local connection with a pairing token |
| You grant | The sites you allow | macOS: Accessibility and Screen Recording for the helper. Windows: nothing | Nothing beyond the app’s own |
| Reused |  | Hub, protocol and panel | Hub, protocol, panel, in-page layer and capture code |
| New work |  | Accessibility reading, screen capture, global keys and the overlay window | A loader and a bridge |

Six decisions taken now keep the two later columns cheap.
- The hub knows nothing about browsers. It receives targets, steps and evidence.
- A target is abstract: a page element, an accessibility element or a screen region. Each has a name, a role, a position and a picture.
- Each surface states its abilities when it connects. A surface without a console leaves that row off the context card, and nothing else changes.
- The panel and the marks are web code that runs in any web view, so they are written once.
- A conformance kit of recorded sessions tests any new surface against the protocol before it ships.
- The hub assumes no single operating system. File paths, the keychain, the local connection and the registration with Chrome sit behind one small platform module.
Seeing an app from outside costs some detail. Exploroo gets each control’s name, role and position and a picture, but no console errors or failed requests. Where an app draws its own interface and tells the system little, pointing falls back to a drawn region.
Each system sets its own terms for the helper:
- macOS. You allow the helper once under Accessibility and under Screen & System Audio Recording. macOS asks again about screen recording from time to time. The accessibility API does not work in a sandboxed app, so the helper is signed and downloaded directly, not through the Mac App Store.
- Windows. UI Automation needs no permission. An app run as administrator stays out of reach unless the helper is signed, installed in a protected folder and marked for UI access.

## Technology and repository
One language, the official SDK for every standard, and no framework where speed matters.

| Choice | Reason |
|---|---|
| TypeScript in strict mode, everywhere | One language for hub, extension and protocol, with shared types |
| Node, current LTS, for the hub | ACP and MCP have official TypeScript SDKs, and the agent adapters for Claude Code and Codex are Node packages |
| Tests on macOS and Windows from the first commit | A desktop app can be on either system, so the hub assumes neither. One platform module holds what differs |
| Chrome extension on Manifest V3 | Side panel, native messaging and per-site permissions |
| No framework in the page, Preact in the panel | The size budget of the in-page layer |
| Schemas as the single source for protocol, settings and tools | Every boundary validates its input. Editors and surfaces in other languages get JSON Schema |
| `@modelcontextprotocol/sdk`, `@agentclientprotocol/sdk` and each AI provider’s own SDK | No private protocols and no compatibility shims |
| pnpm workspace, Vitest, Playwright | Fast unit tests, and real-browser tests with the extension loaded |
| Apache 2.0 | Decided in the requirements |

The repository is one workspace of small packages. Each package has one job, and the hub’s core does no input or output itself, so it runs under test without a browser or an AI.
Setup is two steps: add the extension, then run one command that registers the hub with Chrome. A `doctor` command checks the connection, the AI and the destination, and says in plain words what is missing.
Six gates prove quality, and Exploroo’s own judgement is tested like any other feature.

| Gate | What it checks | Runs |
|---|---|---|
| Unit and contract tests | Policy gate, redaction, schemas, recorded protocol sessions | Every change |
| Browser tests | The extension on fixture apps, including a hostile page | Every change |
| Budgets | Bundle size, capture cost, card size, disk cap | Every change |
| Injection corpus | Pages that try to steer the AI | Every change with a fake AI, nightly with real ones |
| Eval set | Sample remarks with the issue each should become, scored per AI | Nightly and before a release |
| Supply chain | Lockfile, licences, provenance | Every change |

## Build order

[diagram: build order · spikes, 5 slices, public alpha]
Each slice ends at a gate you can check yourself. A slice that misses its gate is fixed before the next one starts.
The five spikes come first, because each answers a question that could change the design.

| Spike | Question | Passes when |
|---|---|---|
| Agents | Can one remark go to Claude Code, Codex and Grok Build over ACP, with the hub’s tools attached and one tool request denied? Does a call to a connector’s tool reach the hub as a request that shows its fields, even where the agent’s own settings allow that tool? | All three return a draft, and the delay is measured. A connector call outside the hook is refused, and one at the hook shows its fields |
| Browser bridge | Does Chrome start the hub on demand, keep the connection alive and grant screenshots the way the design assumes, on macOS and on Windows? | A session survives an idle spell, a page reload and a move to another site, on both systems. On Windows, the local connection refuses another account |
| Voice | Which speech engine is accurate enough for accented English, and how far behind speech is the text? | One engine gives text good enough to draft from, visible while you speak |
| Hostile page | Does the overlay stay usable on pages that fight it: aggressive styles, frames, shadow DOM, a strict content security policy? | Marks stay aligned, and nothing sensitive is reachable from the page |
| Pointing | Do the element descriptor and a cropped picture let the AI name the right element? | The AI names the right element on sample remarks from three apps. The samples become the first eval set |

## Open questions
Three answers are still needed from you. None blocks the spikes.
- Which AI should the first slice use over an API: Claude, GPT or Grok?
- Is Chrome enough for the first release, or is another browser needed early?
- Are the budgets right, above all the 200 MB cap and the reply times?

## Sources
All pages were opened on 24 December 2026.
- Agent Client Protocol: overview, session setup, tool calls and permission requests, content, session modes, and the draft proposal for MCP over ACP
- ACP software: the TypeScript SDK, the adapter for Claude Code and the adapter for Codex
- Chrome extensions: native messaging for message limits and who may connect, the service worker lifecycle for the connection that keeps the worker alive, offscreen documents for the microphone, the side panel, and tab capture permissions
- Speech: the Web Speech API guide and processLocally on MDN, Chrome’s intent to ship, and the model cards for Moonshine and Parakeet v3
- Desktop apps from outside: Windows UI Automation and its limits with elevated apps, macOS accessibility access and privacy settings, Apple’s note that the accessibility API does not fit the sandbox, and the repeated screen recording prompt

