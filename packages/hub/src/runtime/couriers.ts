/** Gives the engine its couriers: the one call to a connector, a file or a report. The gate has let each one through. */
import {
  type Couriers,
  changeToolBeside,
  inTurn,
  type PictureTools,
  pictureToolsAmong,
  type Result,
  type ToolShape,
} from "@exploroo/core";
import type { ConnectorSettings, Settings } from "@exploroo/protocol";
import {
  type Connector,
  createReport,
  deliverToFile,
  openConnector,
  type Report,
  sendPicture,
} from "../destinations/index.js";
import type { Keychain } from "../platform/index.js";
import type { PluginRunner } from "../plugins/index.js";
import { issuesFolder } from "./project-folder.js";

export interface CourierParts {
  settings(): Settings;
  keychain: Keychain;
  plugins: Pick<PluginRunner, "call">;
}

const LIMITS = { startWithinMs: 30_000, answerWithinMs: 90_000 };

/** Opens the connector for one piece of work, and always closes it. */
export async function withConnector<T>(
  id: string,
  { server }: ConnectorSettings,
  keychain: Keychain,
  work: (connector: Connector) => Promise<T>,
): Promise<Result<T>> {
  if (!server) return { ok: false, problem: "The settings do not say how to reach this connector." };
  const opened = await openConnector({ id, server, keychain, ...LIMITS });
  if (!opened.ok) return opened;
  try {
    return { ok: true, value: await work(opened.value) };
  } finally {
    // Closing can take a second, and the answer is here already.
    void opened.value.close().catch(() => {});
  }
}

/** The tool beside the one in use that changes an issue. Undefined when there is none. */
export async function changeTool(
  id: string,
  connector: ConnectorSettings,
  keychain: Keychain,
): Promise<Result<ToolShape | undefined>> {
  const asked = await withConnector(id, connector, keychain, (open) => open.tools());
  const tools = asked.ok ? asked.value : asked;
  if (!tools.ok) return tools;
  const found = changeToolBeside(connector.tool, tools.value);
  return { ok: true, value: found && { tool: found.name, inputSchema: found.inputSchema } };
}

/** The two tools of it that upload a picture. Undefined when it has none. */
export async function pictureTools(
  id: string,
  connector: ConnectorSettings,
  keychain: Keychain,
): Promise<Result<PictureTools | undefined>> {
  const asked = await withConnector(id, connector, keychain, (open) => open.tools());
  const tools = asked.ok ? asked.value : asked;
  if (!tools.ok) return tools;
  const shapes = tools.value.map(({ name, inputSchema }) => ({ tool: name, inputSchema }));
  return { ok: true, value: pictureToolsAmong(connector, shapes) };
}

/** The JSON Schema of the fields of the connector's tool. */
export async function toolSchema(
  id: string,
  connector: ConnectorSettings,
  keychain: Keychain,
): Promise<Result<unknown>> {
  if (connector.heldBy === "agent") {
    return {
      ok: false,
      problem: "Your agent holds this connector, so Exploroo cannot look at its fields.",
    };
  }
  const asked = await withConnector(id, connector, keychain, (open) => open.tools());
  const tools = asked.ok ? asked.value : asked;
  if (!tools.ok) return tools;
  const found = tools.value.find(({ name }) => name === connector.tool);
  return found
    ? { ok: true, value: found.inputSchema }
    : { ok: false, problem: `The connector has no tool named ${connector.tool}.` };
}

export function createCouriers({ settings, keychain, plugins }: CourierParts): Couriers {
  /** One report file for each session and destination. */
  const reports = new Map<string, Report>();
  /** One write after the other: an issue added while another is changed would be lost with the old text. */
  const writing = inTurn();
  return {
    async callConnector({ destinationId, settings: connector, tool, fields, ...about }, signal) {
      const called = await withConnector(destinationId, connector, keychain, async (open) =>
        // Given up while the connector was starting. Nothing has left yet.
        signal.aborted
          ? ({
              status: "refused",
              problem: "The connector took too long to start. Nothing was sent.",
            } as const)
          : open.call(tool, fields, signal, about),
      );
      return called.ok ? called.value : { status: "refused", problem: called.problem };
    },
    callPlugin: (call, signal) => plugins.call(call, signal),
    writeFile: ({ settings: { path }, ...issue }) =>
      writing(() => {
        const { text, pictures, replaces } = issue;
        const folder = issuesFolder(settings());
        return deliverToFile({
          path,
          folder,
          text,
          pictures,
          ...(replaces === undefined ? {} : { replaces }),
        });
      }),
    writeReport({ destinationId, settings: { folder: into }, name, text, pictures }) {
      const folder = issuesFolder(settings());
      const key = JSON.stringify([destinationId, into, folder, name]);
      const report = reports.get(key) ?? createReport({ into, folder, name });
      reports.set(key, report);
      return writing(() => report.write(text, pictures));
    },
    toolSchema: (id, connector) => toolSchema(id, connector, keychain),
    changeTool: (id, connector) => changeTool(id, connector, keychain),
    pictureTools: (id, connector) => pictureTools(id, connector, keychain),
    sendPicture,
  };
}
