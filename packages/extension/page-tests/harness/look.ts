/** Looks into the layer's closed root from the isolated world, so the shipped layer needs no opening for tests. */

export interface Look {
  isUp: boolean;
  harbour: "html" | "body";
  label: string;
  outline: { x: number; y: number; width: number; height: number } | null;
  /** The name beside the outline. */
  name: { x: number; y: number; width: number; height: number } | null;
  sign: string;
  marks: LookedMark[];
}

export interface LookedMark {
  number: string;
  kind: string;
  isAway: boolean;
  isBehind: boolean;
  stroke: { x: number; y: number; width: number; height: number };
  tag: { x: number; y: number; width: number; height: number };
  /** Animations that are still running on the stroke. */
  moving: number;
}

/** Runs inside the page's frame, so it can use nothing from outside itself. */
export function lookInside(): Look | null {
  const open = (element: Element | null) =>
    element instanceof HTMLElement ? chrome.dom.openOrClosedShadowRoot(element) : null;
  const boxOf = (element: Element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return { x, y, width, height };
  };
  const harbour = open(document.body);
  const all = [...document.documentElement.children, ...(harbour?.children ?? [])];
  const host = all.find((element) => open(element)?.getElementById("stage"));
  const root = host && open(host);
  if (!host || !root) return null;
  const outline = root.querySelector(".outline");
  const name = root.querySelector(".name:not([hidden])");
  return {
    isUp: host.isConnected && host.matches(":popover-open"),
    harbour: host.parentNode === harbour ? "body" : "html",
    label: name?.textContent ?? "",
    name: name && boxOf(name),
    outline: outline && !(outline as HTMLElement).hidden ? boxOf(outline) : null,
    sign: root.querySelector("#stage:not(.marks-only) .chip")?.textContent ?? "",
    marks: [...root.querySelectorAll(".mark")].map((mark) => ({
      number: mark.querySelector(".tag")?.textContent ?? "",
      kind: /mark-(\w+)/.exec(mark.className)?.[1] ?? "",
      isAway: mark.classList.contains("away"),
      isBehind: mark.classList.contains("behind"),
      stroke: boxOf(mark.querySelector(".pen") ?? mark),
      tag: boxOf(mark.querySelector(".tag") ?? mark),
      moving: mark.getAnimations({ subtree: true }).filter((one) => one.playState === "running").length,
    })),
  };
}
