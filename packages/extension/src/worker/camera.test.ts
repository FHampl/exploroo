/** When a picture is refused or taken again, and what is hidden while it is taken. */
import { expect, test, vi } from "vitest";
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
const look: Look = { view, frames: [frame(0), frame(4)], closed: [] };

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
