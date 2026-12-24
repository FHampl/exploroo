/** Plug-ins the AI wrote: held apart, shown with their code and grants, and installed only by the person (CUS-3.a). */
import type { PluginSettings, ToolInput } from "@exploroo/protocol";
import type { Result, ToolAnswer } from "../ports.js";
import type { Asks, OpenAsk } from "./asks.js";
import type { Changes } from "./settings-changes.js";
import type { Shared } from "./shared.js";
import { SAYS, TELLS } from "./words.js";

type Held = Extract<OpenAsk, { kind: "plugin" }>;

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
    const { id, label, why, code, receives, tools } = input;
    const verdict = ports.gate.decide({ kind: "plugin-install", by: "ai", pluginId: id });
    if (verdict.verdict === "deny") return { ok: false, text: verdict.why };
    const held = await guard.within("plugin.hold", HOLD_WITHIN_MS, () => ports.plugins.hold(id, code), LATE);
    if (!held.ok) return { ok: false, text: held.problem };
    const settings: PluginSettings = { label, fingerprint: held.value, receives, tools };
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
        warning: SAYS.plugin.warning,
      },
    });
    return { ok: true, text: TELLS.held };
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

  /** The gate is asked again in the person's name, the code is installed, and its grants go into the settings. */
  async #install({ pluginId, fingerprint, settings }: Held): Promise<Result<undefined>> {
    const { guard, ports } = this.#shared;
    const verdict = ports.gate.decide({ kind: "plugin-install", by: "person", pluginId });
    if (verdict.verdict !== "allow") return { ok: false, problem: verdict.why };
    const install = () => ports.plugins.install(pluginId, fingerprint);
    const installed = await guard.within("plugin.install", HOLD_WITHIN_MS, install, LATE);
    if (!installed.ok) return installed;
    return this.#changes.byPerson([{ path: ["plugins", pluginId], value: settings }]);
  }
}
