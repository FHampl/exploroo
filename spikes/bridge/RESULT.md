# Browser bridge: result

Checked live on 24 and 25 December 2026 on macOS (Apple silicon), Node 24.18, in **Chromium** (Chrome for Testing 161.0.8219.4) and **Edge** 159.0.4402.72, both with throwaway profiles. Google Chrome itself is not installed here. "Both" below means these two.

**Answer.** The browser starts the hub on demand and an open port keeps the worker alive through idle, reload and a move to another site. Two assumptions in the design do not hold:

1. **Permission for a site is not enough for screenshots.** Only `activeTab` or the literal `<all_urls>` is, and `activeTab` ends when the tab moves to another origin.
2. **The hub the browser starts dies with the worker**, so a session held in that process is lost when the worker stops.

## Run it

From `spikes/bridge`: `node checks/<n>-*.mjs [chromium] [edge]`. Without a name both run side by side. For Edge on a busy machine run one at a time: its extension menu closes when another window takes the focus. Windows appear on screen. `out/` is ignored by git. `4`, `5` and `7` need the UI DevTools ports 9360 to 9381 free.

## 1. Where the host manifest goes

| Verified | Browser |
|---|---|
| With `--user-data-dir=X` the browser reads `X/NativeMessagingHosts/<name>.json` | both |
| With a custom profile it does **not** read the default user folder. A host that exists only there gives "not found" | Edge |
| It still reads the system folder in `/Library`. A host there gives "forbidden", not "not found" | Edge |

Paths for the setup command. From the documentation of Chrome and Edge, not written to here:

| Browser | macOS, `~/Library/Application Support/...` | Linux, `~/.config/...` | Windows, under `HKCU\Software\...` |
|---|---|---|---|
| Chrome | `Google/Chrome/NativeMessagingHosts` | `google-chrome/NativeMessagingHosts` | `Google\Chrome\NativeMessagingHosts\<name>` |
| Chrome for Testing, from 146 | `Google/ChromeForTesting/NativeMessagingHosts` | `google-chrome-for-testing/NativeMessagingHosts` | not documented |
| Chromium | `Chromium/NativeMessagingHosts` | `chromium/NativeMessagingHosts` | `Chromium\NativeMessagingHosts\<name>` (listed in Edge's search order) |
| Edge | `Microsoft Edge/NativeMessagingHosts`, other channels `Microsoft Edge Beta`, `Dev`, `Canary` | `microsoft-edge/NativeMessagingHosts` | `Microsoft\Edge\NativeMessagingHosts\<name>` |

On Windows the default value of the key is the full path of the manifest file. Edge falls back to the Chromium and Chrome keys and reads only the first manifest it finds, so every manifest must list the IDs of both stores.

## 2. The launcher

Both: with `PATH=/usr/bin:/bin:/usr/sbin:/sbin` a `#!/usr/bin/env node` host fails with "Native host has exited." The wrapper in `hub/install.mjs` works. Chromium started by launchd through `open -n` (`checks/9-finder.mjs`) starts the hub too. A literal double click in the Finder was not made.

```sh
#!/bin/sh
exec '/absolute/path/to/node' '/absolute/path/to/hub.mjs' "$@"
```

The path to Node is fixed at setup. If a version manager removes that Node, the hub stops starting, so `doctor` must check it. The extension only sees "Native host has exited."

## 3. Pinned ID

Both: a public key in the manifest `key` gives the same ID on every load. A second extension with another ID gets "Access to the specified native messaging host is forbidden." and the hub is not started. The stores may assign their own IDs, so `allowed_origins` needs the development, Chrome Web Store and Edge Add-ons IDs.

## 4. Keeping the connection

`checks/3-idle.mjs`, with no debugger on the worker, because a debugger keeps it alive and would fake the result.

| Case | Chromium | Edge |
|---|---|---|
| Control extension without a port | stopped after 30 s | stopped after 30 s |
| Silent open port | alive after 370 s and 420 s | alive after 360 s and 420 s, **but not on an overloaded machine** |
| Then reload, then another site | same worker, same hub | same worker, same hub |

**Edge lost the worker in four runs** after 82, 114, 142 and 289 s with the port open, and the hub went with it. In one of them the hub sent a message every 20 s, which did not help. All four fell in a time when other work kept the load average near 200. Chromium survived four runs in the same period. The cause is not proven; load is the only difference I know of. Design for it: the worker can die at any time, so reconnect and do not keep the only copy of the session in the process the browser starts.

| Event (`checks/2-lifecycle.mjs`, both) | What happens |
|---|---|
| Worker stops | The hub's stdin closes. The hub must exit on that |
| Hub ignores the closed stdin | The browser kills it, 3 to 4 s later on a calm machine, up to 32 s on a busy one |
| Hub crashes | `onDisconnect` with "Native host has exited." The worker lives on. A new `connectNative` starts a new hub in 40 to 540 ms |
| Browser is killed | The hub sees the closed stdin and exits |
| Hidden document as owner of the port | Not possible: `connectNative` does not exist there |

**A shape that keeps the session** (`hub/relay.mjs`, `checks/8-detached-hub.mjs`, both): the browser starts a small relay, the hub runs detached behind a socket with mode 0600 and leaves on its own 4 s after the last relay. The same hub and its count of remarks survived a stopped worker, and the hub was gone after the browser was killed.

## 5. Screenshots

Both browsers gave the same answers (`checks/4-screenshots.mjs`). Refusal is always "Either the '&lt;all_urls&gt;' or 'activeTab' permission is required."

| Grant | `captureVisibleTab` |
|---|---|
| None | refused |
| `activeTab` after an icon click or the command key | works, 10 to 50 ms |
| ... after another page of the same origin, or a reload | works |
| ... after another origin, and after coming back to the first | refused until the next click |
| ... in a second tab of the same origin | refused |
| Optional permission for that site | **refused** |
| Optional `http://*/*` and `https://*/*` | **refused** |
| Optional `<all_urls>` | works everywhere |
| Icon click with `openPanelOnActionClick: true` | **refused**: the panel opens but no `activeTab` is given and `onClicked` does not fire |

So open the panel yourself. This gives both the panel and the grant:

```js
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
chrome.action.onClicked.addListener((tab) => chrome.sidePanel.open({ windowId: tab.windowId }));
```

**Without `<all_urls>`** there is one more way, verified in both: `chrome.tabCapture.getMediaStreamId` right after the click, opened in the hidden document. Frames kept coming after a move to another origin. It needs the `tabCapture` permission. The frame had the size of the whole display (3456 x 2234) because no size was asked for. Whether the browser shows a sharing indicator was not checked.

**The call can hang.** In Chromium a picture of a covered or minimised window never settles. Edge answered in both runs of that check, but it also hung on the overloaded machine. Always race it with a time limit (`within` in `ext/src/worker.js`).

### Permission under automation

| Route | Proves | Leaves unproven |
|---|---|---|
| Press the real prompt through UI DevTools (`lib/ui.mjs`), both browsers | The request, the prompt's text, the grant, the behaviour after it | A person's mouse. It relies on names inside the browser that can change with a version |
| `Extensions.triggerAction` over CDP, both | `onClicked`, `activeTab`, opening the panel | That the icon is visible and can be found |
| Command key over CDP, both | `chrome.commands`, `activeTab`, opening the panel | Clashes with the system's own shortcuts |
| Test build with `host_permissions` | Everything after the grant | The request and refusal. With `<all_urls>` it also **hides** the screenshot problem above |

Recommended: `triggerAction` for most tests, one test on the real prompt, and the site list in a test build only where screenshots are not involved.

```js
args: ['--enable-ui-devtools=9360', '--enable-features=ui-debug-tools-enable-synthetic-events']
const ui = await connectUi(9360);   // before the prompt opens, later connections are not answered
await answerPrompt(ui);             // presses by position, since labels follow the system language
```

## 6. Side panel

Both (`checks/5-panel.mjs`): opened by the real icon and by the command key. Opened with `windowId` it stays, as the same document, across navigation, reload and other tabs.

Playwright (`checks/10-playwright.mjs`, both, and Chromium also headless): the panel is missing from `context.pages()`. A second client finds it, and clicks there are trusted:

```js
// launch with --remote-debugging-port=9391 and --enable-unsafe-extension-debugging
const cdp = await context.browser().newBrowserCDPSession();
await cdp.send('Extensions.triggerAction', { id, targetId /* of type "tab" */ });
const joined = await chromium.connectOverCDP('http://127.0.0.1:9391');
const panel = joined.contexts().flatMap((c) => c.pages()).find((p) => p.url().endsWith('/panel.html'));
```

Wait until the worker answers before triggering, or the click is lost. `page.keyboard.press` did not reach `chrome.commands`; a raw `Input.dispatchKeyEvent` with a native key code did.

I found no picture of the whole window without Screen Recording, and did not try `screencapture`, which could raise a system prompt. Page and panel can each be captured over CDP (`out/<browser>-page.png`, `-panel.png`). That does not show the browser's frame around them.

## 7. Page errors without the debugger

Same in both (`checks/6-page-errors.mjs`), also on a page with a strict content security policy.

| | MAIN world at `document_start` | Isolated content script | `webRequest` | Resource timing |
|---|---|---|---|---|
| `console.error`, `console.warn` | message | no | no | no |
| Uncaught error | message, line, stack | no | no | no |
| Unhandled rejection | message | no | no | no |
| Failed image | URL | URL | URL, status | URL, status |
| fetch or XHR 404, 500 | no | no | URL, status | URL, status |
| Dropped connection | rejection text, if unhandled | no | URL, `net::ERR_EMPTY_RESPONSE` | URL, status 0 |
| Status of the page itself | no | no | yes | not checked |
| Request to a site that is not allowed | no | no | **nothing** | URL, status 0 |

Use the MAIN script for errors, `webRequest` for the network, and resource timing for the addresses of requests to other sites. The page can forge anything the MAIN script reports.

**Trap, both:** a `webRequest` listener added before the site was granted stays silent. Remove and add it again after the grant (`listen()` in `ext/src/worker.js`).

## 8. Content scripts only where allowed

Both: `registerContentScripts` with the allowed origin works in both worlds. The other site produced no events, and `executeScript` there was refused. Registration does not touch open pages; `executeScript` into them works, but errors from before that are lost. See `watch` and `injectOpenTabs`.

## 9. Message size

| | Both |
|---|---|
| To the hub, 5 MB and 60 MB | works |
| To the hub, 65 MB | `postMessage` throws "Message exceeded maximum allowed size of 64MiB." |
| To the extension, exactly 1 MiB | works |
| To the extension, one byte more | The port closes with "Error when communicating with the native messaging host." and **the hub is ended** |

The hub must refuse to send more than 1,048,576 bytes of JSON, counted in bytes.

## 10. Microphone

Both, with a fake device and the real prompt (`checks/7-microphone.mjs`):

| Where | Before permission | After permission |
|---|---|---|
| Hidden document | "NotAllowedError: Permission dismissed", no prompt | works |
| Side panel | the same, no prompt | works |
| Extension page in a tab | the browser's prompt appears | works |

One grant in an extension tab covers all three. The user must pick the first choice, "allow while visiting". The one-time choice was not tested. So first use needs a small setup tab. `--use-fake-ui-for-media-stream` hides all of this.

`--use-file-for-fake-audio-capture` delivers silence unless `--disable-features=AudioServiceOutOfProcess` is added, because the sandbox cannot read the file.

## What changes in the architecture

1. **Hard boundaries, first row, and session start.** Choose how screenshots work after a move to another origin: (a) ask for the icon or command key again on each new origin, (b) offer `<all_urls>` as an option, whose prompt says "read and change all your data on all websites", or (c) keep a tab stream. (a) fits the text as written. The permission for a site is still needed for the layer and the network events.
2. **The parts, Session.** "Hub, in memory" needs the relay with a detached hub, or a journal that restores the whole session. The hub's lifetime rule becomes "ends shortly after the last connection".
3. **Worker.** Reconnect on `onDisconnect` and on every wake. Add listeners again after a grant. Put a time limit on pictures.
4. **Worker row, "opens the microphone".** Add the setup tab for the first permission.
5. **Protocol.** A hard check of 1 MiB on what the hub sends.
6. **Setup and `doctor`.** Absolute Node path, one manifest per browser, three extension IDs.

## Not proven

- **Windows, all of it:** the registry keys, a `.bat` or `.exe` launcher and its quoting, binary mode on stdio, whether a detached hub survives there (Chrome may hold it in a job object), the access rules of a named pipe against another account, keepalive, and the UI DevTools route.
- **Linux:** paths come from the documentation only.
- **Google Chrome:** a branded build may differ, above all in `Extensions.loadUnpacked` and `--load-extension`.
- **Store IDs**, and what a store update of the extension does to an open port.
- **A real microphone:** macOS also asks for the browser itself.
- **Sleep and wake of the computer.** Idle was at most 7 minutes.
