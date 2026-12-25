/** Plug-ins the AI wrote: held apart, shown with their code and grants, and installed only by the person (CUS-3.a). */
import type { PluginSettings, SettingChange, ToolInput } from "@exploroo/protocol";
import { entry } from "../policy/same-json.js";
import type { Result, ToolAnswer } from "../ports.js";
import type { Asks, OpenAsk } from "./asks.js";
import type { Changes } from "./settings-changes.js";
import type { Shared } from "./shared.js";
import { SAYS, TELLS } from "./words.js";

type Held = Extract<OpenAsk, { kind: "plugin" }>;

/**
 * Code is approved by reading it. A letter from another script that looks like a Latin one, a filler that is a
 * valid name and draws nothing, or a mark that turns the line around makes the reading worthless.
 */
const NOT_PLAIN = /[^\t\n\r\x20-\x7e]/u;
const HOLD_WITHIN_MS = 10_000;
const LATE: Result<never> = { ok: false, problem: "The disk did not answer." };

export class PluginProposals {
  readonly #shared: Shared;
  readonly #asks: Asks;
  readonly #changes: Changes;

  constructor(shared: Shared, asks: Asks, changes: Changes) {
    this.#shared = shared;
    this.#asks = asks;
    this.#changes = changes;
  }

  /** `propose_plugin`. Nothing runs here: the code is put aside and the person is asked. */
  async propose(input: ToolInput<"propose_plugin">): Promise<ToolAnswer> {
    const { guard, ports } = this.#shared;
    const { id, label, why, code, receives, tools, runs } = input;
    const unfit = this.#unfit(input);
    if (unfit !== undefined) return { ok: false, text: unfit };
    const verdict = ports.gate.decide({ kind: "plugin-install", by: "ai", pluginId: id });
    if (verdict.verdict === "deny") return { ok: false, text: verdict.why };
    const held = await guard.within("plugin.hold", HOLD_WITHIN_MS, () => ports.plugins.hold(id, code), LATE);
    if (!held.ok) return { ok: false, text: held.problem };
    const settings: PluginSettings = { label, fingerprint: held.value, receives, tools, runs };
    const askId = ports.clock.id("ask");
    this.#asks.open({
      kind: "plugin",
      pluginId: id,
      fingerprint: held.value,
      settings,
      message: {
        type: "ask",
        id: askId,
        kind: "plugin",
        title: SAYS.plugin.askTitle(label),
        why,
        open: true,
        code,
        receives,
        tools,
        runs,
        warning: SAYS.plugin.warning,
      },
    });
    return { ok: true, text: TELLS.held };
  }

  /** CUS-3.b: what runs by itself must be a granted tool, and the tool that delivers issues does nothing else. */
  #unfit({ id, tools, runs, code }: ToolInput<"propose_plugin">): string | undefined {
    const odd = NOT_PLAIN.exec(code);
    if (odd) {
      const point = (odd[0].codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
      return TELLS.codeUnseen(`U+${point}`, code.slice(0, odd.index).split("\n").length);
    }
    const named = [runs.remark, runs.issue, runs.logged].flatMap((tool) => tool ?? []);
    const unknown = named.find((tool) => !tools.includes(tool));
    if (unknown !== undefined) return TELLS.runsUnknown(unknown);
    if (runs.issue === undefined) return undefined;
    if (runs.issue === runs.remark || runs.issue === runs.logged) return TELLS.issueToolShared(runs.issue);
    return this.#isTaken(id) ? TELLS.destinationTaken(id) : undefined;
  }

  /** A destination of that name which is not this plug-in's own. */
  #isTaken(pluginId: string): boolean {
    const known = entry(this.#shared.settings().destinations, pluginId);
    return known !== undefined && !(known.kind === "plugin" && known.plugin === pluginId);
  }

  /** The person's click on the card. A no throws the code away. */
  async answer(askId: string, allow: boolean): Promise<void> {
    const ask = this.#asks.close(askId);
    if (ask?.kind !== "plugin") return;
    const { guard, ports, talk } = this.#shared;
    const { pluginId, fingerprint } = ask;
    if (!allow) {
      await guard.within(
        "plugin.discard",
        HOLD_WITHIN_MS,
        () => ports.plugins.discard(pluginId, fingerprint),
        undefined,
      );
      return;
    }
    const installed = await this.#install(ask);
    if (!installed.ok) {
      talk.exploroo({ id: ports.clock.id("reply"), text: SAYS.plugin.notInstalled(installed.problem) });
    }
  }

  /**
   * The gate is asked again in the person's name, the code is installed, and its grants go into the settings.
   * A plug-in that delivers issues becomes a destination by the same yes, with approval on.
   */
  async #install({ pluginId, fingerprint, settings }: Held): Promise<Result<undefined>> {
    const { guard, ports } = this.#shared;
    const { label, runs } = settings;
    const verdict = ports.gate.decide({ kind: "plugin-install", by: "person", pluginId });
    if (verdict.verdict !== "allow") return { ok: false, problem: verdict.why };
    if (runs.issue !== undefined && this.#isTaken(pluginId)) {
      return { ok: false, problem: SAYS.plugin.taken(pluginId) };
    }
    const install = () => ports.plugins.install(pluginId, fingerprint);
    const installed = await guard.within("plugin.install", HOLD_WITHIN_MS, install, LATE);
    if (!installed.ok) return installed;
    const moments = Object.entries(runs).flatMap(([moment, tool]) =>
      tool === undefined ? [] : [[moment, tool]],
    );
    const entered = { ...settings, runs: Object.fromEntries(moments) as Record<string, string> };
    const changes: SettingChange[] = [{ path: ["plugins", pluginId], value: entered }];
    if (runs.issue !== undefined) {
      const destination = { kind: "plugin", label, plugin: pluginId, tool: runs.issue, approval: true };
      changes.push({ path: ["destinations", pluginId], value: destination });
    }
    const words = { said: SAYS.plugin.installed(label), what: SAYS.plugin.what(label) };
    return this.#changes.byPerson(changes, words);
  }
}
