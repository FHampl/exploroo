/** When a picture is refused or taken again, and what is hidden while it is taken. */
import { afterEach, expect, test, vi } from "vitest";
import { Camera, type CameraWork, REASONS } from "./camera.js";
import type { Look, SeenFrame } from "./look.js";
import type { FrameAt } from "./pages.js";

vi.mock("./paint.js", () => ({ paint: async (raw: object) => raw }));

const view = { width: 10, height: 10, scale: 1 };
const frame = (frameId: number): SeenFrame => ({
  frameId,
  inner: { x: 0, y: 0, scale: 1 },
  measured: { origin: "http://a.test", view, secrets: [], marks: [], frames: [] },
});
afterEach(() => void vi.useRealTimers());

const look: Look = { view, frames: [frame(0), frame(4)], closed: [], scroll: { x: 0, y: 0 } };

function rig(changes: Partial<CameraWork> = {}) {
  const seen: string[] = [];
  const work = {
    mayShoot: async () => ({ windowId: 1, address: "http://a.test/orders" }),
    look: async () => look,
    capture: async () => {
      seen.push("picture");
      return "data:";
    },
    showSign: async ({ frameId }: FrameAt, isShown: boolean) =>
      void seen.push(`${isShown ? "sign" : "no sign"} ${frameId}`),
    colours: { ink: "", paper: "", redPen: "" },
    ...changes,
  };
  return { camera: new Camera(work), seen };
}

test("[CTX-3.a] Exploroo's own sign and outline are away in every frame, and only while the picture is taken, also when that fails", async () => {
  const good = rig();
  expect(await good.camera.shoot(1)).toMatchObject({ ok: true });
  expect(good.seen).toEqual(["no sign 0", "no sign 4", "picture", "sign 0", "sign 4"]);
  const bad = rig({ capture: () => Promise.reject(new Error("no")) });
  expect(await bad.camera.shoot(1)).toEqual({ ok: false, reason: REASONS.failed });
  expect(bad.seen).toEqual(["no sign 0", "no sign 4", "sign 0", "sign 4"]);
});

test("[CTX-3.a] a page that has moved on before its picture gives none", async () => {
  const addresses = ["orders", "quotes"];
  const { camera, seen } = rig({
    mayShoot: async () => ({ windowId: 1, address: `http://a.test/${addresses.shift() ?? "quotes"}` }),
  });
  expect(await camera.shoot(1)).toEqual({ ok: false, reason: REASONS.movedOn });
  expect(seen).toEqual([]);
});

test("[SEC-1.a] a tab that is left while its picture is taken gives none", async () => {
  let isInFront = true;
  const { camera } = rig({
    mayShoot: async () =>
      isInFront ? { windowId: 1, address: "http://a.test/" } : { reason: REASONS.notInFront },
    capture: async () => {
      isInFront = false;
      return "data:";
    },
  });
  expect(await camera.shoot(1)).toEqual({ ok: false, reason: REASONS.notInFront });
});

const count = (seen: string[]) => seen.filter((one) => one === "picture").length;

test("[CTX-3.a][SPD-1.a] a picture taken ahead is used while the page looks the same, and only then", async () => {
  let now = look;
  let address = "http://a.test/orders";
  const { camera, seen } = rig({ look: async () => now, mayShoot: async () => ({ windowId: 1, address }) });
  const ahead = await camera.shoot(1, "if-changed");
  expect(await camera.shoot(1, "if-changed")).toEqual(ahead);
  expect(seen).toEqual(["no sign 0", "no sign 4", "picture", "sign 0", "sign 4"]);
  const changes: (() => void)[] = [
    () => {
      now = { ...look, scroll: { x: 0, y: 40 } };
    },
    () => {
      now = { ...look, closed: [{ x: 1, y: 1, width: 5, height: 5 }] };
    },
    () => {
      address = "http://a.test/quotes";
    },
    // The person has clicked something in the page.
    () => camera.changed(1),
  ];
  for (const [index, change] of changes.entries()) {
    change();
    await camera.shoot(1, "if-changed");
    expect(count(seen)).toBe(index + 2);
  }
  // Asked for the page as it is now, it is always a new one.
  await camera.shoot(1);
  expect(count(seen)).toBe(6);
}, 10_000);

test("[CTX-3.a] a picture taken ahead belongs to one remark, although the page looks the same at the next one", async () => {
  const { camera, seen } = rig();
  void camera.shoot(1, "if-changed");
  const last = camera.shoot(1, "if-changed");
  camera.next();
  const other = camera.shoot(1, "if-changed");
  await Promise.all([last, other]);
  expect(count(seen)).toBe(2);
  await camera.shoot(1, "if-changed");
  expect(count(seen)).toBe(2);
});

test("[SEC-1.a][SPD-3.a] a picture taken ahead is forgotten, also when it was still on its way", async () => {
  const { camera, seen } = rig();
  const underWay = camera.shoot(1, "if-changed");
  camera.forget();
  await underWay;
  await camera.shoot(1, "if-changed");
  expect(count(seen)).toBe(2);
});

test("[SPD-1.a] two pictures at once, and never more than two within a second", async () => {
  vi.useFakeTimers();
  const { camera, seen } = rig();
  const all = Promise.all([camera.shoot(1), camera.shoot(1), camera.shoot(1)]);
  await vi.advanceTimersByTimeAsync(50);
  expect(count(seen)).toBe(2);
  await vi.advanceTimersByTimeAsync(900);
  expect(count(seen)).toBe(2);
  await vi.advanceTimersByTimeAsync(200);
  expect(count(seen)).toBe(3);
  await all;
});
