/** Presses the buttons of the browser's own prompts, through Chromium's debugging of its own interface. */
import { createServer } from "node:net";

interface Node {
  nodeId: number;
  nodeName: string;
  attributes?: string[];
  children?: Node[];
}
interface Found {
  id: number;
  name: string;
  widget: string;
}
type Send = <T>(method: string, params?: object) => Promise<T>;

export const promptArgs = (port: number) => [
  `--enable-ui-devtools=${port}`,
  "--enable-features=ui-debug-tools-enable-synthetic-events",
];

export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  return typeof address === "object" && address ? address.port : 0;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function allOf(node: Node, widget = ""): Found[] {
  const attributes = node.attributes ?? [];
  const name = attributes[attributes.indexOf("name") + 1] ?? "";
  const inside = node.nodeName === "Widget" ? name : widget;
  const own = { id: node.nodeId, name, widget: inside };
  return [own, ...(node.children ?? []).flatMap((child) => allOf(child, inside))];
}

async function sizeOf(send: Send, nodeId: number): Promise<{ x: number; y: number }> {
  interface Style {
    cssProperties: { name: string; value: string }[];
  }
  const styles = await send<{ matchedCSSRules?: { rule: { style: Style } }[]; inlineStyle?: Style }>(
    "CSS.getMatchedStylesForNode",
    { nodeId },
  );
  const all = [...(styles.matchedCSSRules ?? []).map(({ rule }) => rule.style), styles.inlineStyle];
  const value = (name: string) =>
    Number(all.flatMap((style) => style?.cssProperties ?? []).find((one) => one.name === name)?.value);
  return { x: Math.round(value("width") / 2) || 10, y: Math.round(value("height") / 2) || 10 };
}

export class Prompts {
  readonly #send: Send;
  readonly close: () => void;

  private constructor(send: Send, close: () => void) {
    this.#send = send;
    this.close = close;
  }

  /** Before a prompt opens. While one is open the browser takes no new connection. */
  static async connect(port: number): Promise<Prompts> {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/0`);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    const waiting = new Map<number, (result: unknown) => void>();
    socket.onmessage = ({ data }) => {
      const { id, result } = JSON.parse(String(data));
      waiting.get(id)?.(result);
      waiting.delete(id);
    };
    let last = 0;
    const send: Send = (method, params = {}) =>
      new Promise((resolve) => {
        last += 1;
        waiting.set(last, (result) => resolve(result as never));
        socket.send(JSON.stringify({ id: last, method, params }));
      });
    return new Prompts(send, () => socket.close());
  }

  /** By position, because the words follow the system's language. */
  async press(widget: RegExp, button: number): Promise<void> {
    // Watching the interface while the prompt opens crashes the browser, so it starts only now.
    await pause(1500);
    await this.#send("DOM.enable");
    await this.#send("CSS.enable");
    for (const until = Date.now() + 10_000; Date.now() < until; await pause(200)) {
      await this.#send("DOM.disable");
      await this.#send("DOM.enable");
      const { root } = await this.#send<{ root: Node }>("DOM.getDocument");
      const buttons = allOf(root).filter((one) => widget.test(one.widget) && one.name === "MdTextButton");
      const target = buttons.at(button);
      if (!target) continue;
      // The browser ignores a click right after a prompt has appeared.
      await pause(900);
      const at = { ...(await sizeOf(this.#send, target.id)), button: "left", wheelDirection: "none" };
      for (const type of ["mouseEntered", "mousePressed", "mouseReleased"])
        await this.#send("DOM.dispatchMouseEvent", { nodeId: target.id, event: { type, ...at } });
      await this.#send("DOM.disable");
      return;
    }
    throw new Error(`No prompt like ${widget}`);
  }
}
