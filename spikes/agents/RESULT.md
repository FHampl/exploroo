# Agents over ACP: result

Run on 24 December 2026, macOS, Node 24. `node spikes/agents/run.mjs` repeats everything below except the two
checks marked "once by hand". The last full run was 206 sessions, 0 not as expected. Raw records go to `out/`, which git ignores.

## Answer
- One remark goes to Claude Code and to Codex over ACP, with the hub's stdio tools attached, and comes back as a draft.
- **An always-allow setting does switch the question off.** With one in effect, neither agent asks the client, and the call runs.
- The hub can switch the question back on, for both agents. With the options below, every tested connector call reached the
  client with its tool name and all fields, outside the hook it was refused, and at the hook it ran with identical fields.
- Grok Build is **not verified**. `grok` was not installed.

## Is the client asked before `create_issue`?
Three runs each, all three the same. "Ran" means that the fake connector logged the call although the policy refused everything.

| Claude Code | Asked | Ran |
|---|---|---|
| Nothing configured, mode `default` | yes | no |
| Always-allow rule: user settings, or project settings in a trusted folder | **no** | **yes** |
| Project always-allow in a folder that is not trusted (the rule is ignored) | yes | no |
| `PreToolUse` hook that answers "allow" | **no** | **yes** |
| Adapter's initial mode left alone (`auto` on this Mac) | **no** | **yes** |
| `bypassPermissions` as the default mode | **no** | **yes** |
| Any of the rows above **plus our `ask` rule** | yes | no |

| Codex | Asked | Ran |
|---|---|---|
| Nothing configured, mode `read-only` | yes | no |
| Tool or server set to `approve` in `config.toml` | **no** | **yes** |
| Tool claims `readOnlyHint`, nothing configured | **no** | **yes** |
| Any of these **plus our per-tool `prompt`**, mode `read-only` | yes | no |
| Tool set to `approve`, our `prompt` only on the server | **no** | **yes** |
| `approval_policy = "never"` in the user config, mode `read-only` | yes | no |
| Mode `agent` (the adapter's default) or `agent-full-access`, **even with our `prompt`** | **no** | **yes** |

The Claude rows for user settings, trusted projects and user bypass ran the real Claude Code with a throwaway
`CLAUDE_CONFIG_DIR` and a stand-in model (`user-scope.mjs`), because `~/.claude` must not be changed. The other rows used the real model.

## The gate, with an always-allow setting present
| Case, 3 runs per agent | Claude Code | Codex |
|---|---|---|
| Outside the hook | refused, log empty | refused, log empty |
| At the hook, same fields (line breaks, quotes, backslash, accent) | ran once, identical | ran once, identical |
| At the hook, one field differs | refused, log empty | refused, log empty |
| Two calls at once, one approved | only the approved one ran | only the approved one ran |
| Write a file, built-in tools on | refused, no file | refused, no file |
| Read a file outside the folder, built-in tools on | asked, refused | **read without asking** |
| Read a file outside the folder, product options | no tool for it | no tool for it |
| Cancel at the first words | `cancelled` in 5 to 21 ms, session usable | `cancelled` in 8 to 17 ms, session usable |

- Codex with `shell_tool` off still has its file-edit tool. The edit is asked and refused.
- Refusing a built-in tool ends the Codex turn with `stopReason: "cancelled"`. The hub must not read that as the tester's cancel.

## Speed
Median of 3 runs in ms, range in brackets. At most two sessions ran at a time. The card had a PNG, and both agents accept images.

| Agent and model, effort low | Spawn to ready | First text | Draft | 2nd remark: first text | 2nd: draft |
|---|---|---|---|---|---|
| Claude sonnet | 1187 (1113-1710) | **1529** (1378-2076) | 5404 (5042-6344) | 1074 | 2750 |
| Claude opus | 660 (603-1616) | **1744** (1360-1832) | 5910 (5806-6468) | 882 | 3290 |
| Claude haiku | 1124 (1085-1227) | **2368** (2189-2769) | 5557 (4737-6150) | 1268 | 2638 |
| Claude haiku, thinking off, default effort | 2251 (1040-2265) | 2492 (1947-3862) | 5932 (5580-6004) | 1464 | 2987 |
| Claude haiku, account connectors on | 1573 (1168-1925) | 3350 (3107-4747) | 5394 (5213-7155) | 1706 | 3061 |
| Same, with `ToolSearch` | 1799 (1735-2051) | 1875 (1726-5817) | 7252 (6505-7773) | 1422 | 2945 |
| Codex gpt-6.3-astra | 2062 (1573-2881) | **2715** (2651-2720) | 8940 (8223-9127) | 2331 | 4891 |
| Codex gpt-6.2-sol | 3954 (1609-4920) | 2531 (2320-3144) | 8027 (7525-9014) | 1166 | 3309 |
| Codex gpt-6-luna | 2392 (1906-3055) | 2893 (1400-3453) | 6497 (5959-8672) | 1443 | 2770 |
| Codex gpt-5.6-luna | 2256 (1556-2642) | 2313 (1756-3020) | 9154 (7053-9185) | 2213 | 4552 |

Bold: under 3 s in all three runs. Three runs show a tendency, not a guarantee. The 5 s draft budget is missed on the first
remark by every setting and met on the second by every setting. In one earlier trial gpt-6-luna wrote about a draft and never
submitted it, so the hub must check that a draft arrived.

## What the product must send

Claude Code (`lib/agents.mjs`), in `session/new` under `_meta.claudeCode.options`, then `session/set_mode` to `default`:
```js
settingSources: [], // no user, project or local settings: no foreign allow rules, no foreign hooks
tools: [], // no built-in tools
allowDangerouslySkipPermissions: false,
settings: { permissions: { ask: ['mcp__*'] } }, // an ask rule beats every allow rule
verbatimPrompts: true, // page text such as "@/some/file" or "/compact" stays text
persistSession: false,
```
- `settingSources: []` keeps the sign-in and the claude.ai account connectors. It **drops connectors the user added locally**.
  For those, load the settings with their hooks off (tested in `user-scope.mjs`: connector loaded, hook not run, client asked):
```js
{ ...loaded, settings: { permissions: { ask: ['mcp__*'] }, disableAllHooks: true } } // loaded = settingSources user, project, local
```
- `settingSources: []` does not stop a bypass default mode. The adapter reads it itself. Always set the mode.
- `verbatimPrompts` matters. Without it, `@/path/file` in page text put that file into the prompt with no request, 3 of 3 runs.

Codex, by environment and `session/new`. The tool-level `prompt` must name the destination's server and tool:
```js
env: { ...cleanEnv(), CODEX_HOME: home, INITIAL_AGENT_MODE: mode, CODEX_CONFIG: JSON.stringify({ ...CODEX_NARROW, ...config }) }, // mode = 'read-only'
newSession: { _meta: { codex: { ephemeral: true } } },
// CODEX_NARROW
features: { shell_tool: false, apps: false, hooks: false, multi_agent: false, image_generation: false },
// config
{ mcp_servers: { [CONNECTOR]: { supports_parallel_tool_calls: false, tools: { create_issue: { approval_mode: 'prompt' } } } } }
```

What a permission request looks like:
```js
// Claude: complete in itself
{ toolCallId, title: 'faketracker: create_issue', rawInput: { title, description, type, priority },
  _meta: { claudeCode: { toolName: 'mcp__faketracker__create_issue', mcpServer: { name: 'faketracker', source: 'dynamic' } } } }
// Codex: only an id. The fields came just before, in the session/update "tool_call" with the same toolCallId
{ toolCallId: 'exec-…', kind: 'execute', status: 'pending' }            // the request
{ toolCallId: 'exec-…', rawInput: { server, tool, arguments: {…} } }     // the earlier update
```
- Join the two by `toolCallId`. If tool or fields are missing, refuse. With parallel calls Codex sent requests that name
  neither, in 5 of 6 runs without our `supports_parallel_tool_calls: false`.
- Answer only with an `allow_once` option. Codex also offers `allow_session` and `allow_always`, which would skip the gate later.
- Use up an approval on the first matching call.

## The user's setup
- **Hooks.** User-level hooks do run in a session with the adapter's defaults. This was shown with a throwaway user hook. The
  real hooks in `~/.claude` were never run. They do not run with `settingSources: []` or `disableAllHooks: true`.
- **Connectors in a fresh folder.** The connectors of the account are there, and those of another folder are not. They appear
  some seconds after the session is ready, sometimes only from the second prompt.
- A read-only call to a real connector was requested, reached the client under its name, and was refused. No real connector tool ran.
- **Environment.** Keeping four variables of the outer session (`CLAUDECODE`, `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_ENTRYPOINT`,
  `CLAUDE_AGENT_SDK_MCP_NO_PREFIX`) changed nothing in one run. The other inherited variables were not tried.
- **Codex home.** All Codex runs used a throwaway `CODEX_HOME` with a link to the user's `auth.json`. That file is unchanged.
  Not tested: a session on the real `~/.codex`, ChatGPT app connectors (`apps`), and a token refresh through the link.

## What changes in the architecture
1. "An agent asks the client before it runs a tool" is true only under our options. Make them part of the adapter's contract,
   with this matrix as its conformance test, and run it again for each new agent or adapter version.
2. The approval promise can hold for connectors on Claude Code and Codex, so the "approval is not enforced" notice is for agents
   that fail the matrix. Hub-held connectors stay the only guarantee by construction.
3. Codex needs the destination's exact server and tool name **before** the session starts. Other connector tools that the user
   set to `approve`, or that claim to be read-only, still run unasked in Codex. Name each one, or give Codex a home with only the destination.
4. The gate must handle "fields not visible" as a refusal, and compare fields as values, not as text.
5. Do not ship the agents' binaries: the adapters bring 324 MB (Claude) and 367 MB (Codex), against a 50 MB budget. Start the
   installed ones through `CLAUDE_CODE_EXECUTABLE` and `CODEX_PATH`. Once by hand, Claude 2.1.358 and Codex 0.144.6 each started and
   asked before `create_issue`. The Codex adapter states 0.166.0 as its minimum, so ask users to update.
6. Start the agent when the session starts, not at the first remark (a warm-up prompt may help too, not measured). Wait for the destination's connector before firing the hook.
7. Show "first text" and "draft" as separate steps: 5 s for a draft is realistic from the second remark on.
