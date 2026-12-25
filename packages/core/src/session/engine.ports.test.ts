/** The outside fails in every way it can. The engine goes on, loses no remark, and says what happened. */
import { expect, test } from "vitest";
import { ALL, Disk, pictureFor, Rig } from "./testing/rig.js";

const never = () => new Promise<never>(() => undefined);
const throws = () => {
  throw new Error("the outside broke");
};

test("[SPD-2.a] a surface that cannot be reached, a voice that breaks and a log that throws stop nothing", async () => {
  const disk = new Disk();
  const rig = new Rig(disk, {
    send: throws,
    speaker: { say: () => Promise.reject(new Error("no sound device")), hush: throws },
    log: { note: throws, problem: throws },
  });
  await rig.on();
  await rig.speak("the total is wrong");
  await rig.speak("the button is cut off");
  expect(disk.drafts.disk.size).toBe(2);
  expect(disk.remarks.disk.size).toBe(0);
});

test("[SPD-3.b] a picture store that never answers costs the remark nothing but the stored picture", async () => {
  const disk = new Disk();
  const { evidence } = disk;
  const read = (id: string) => evidence.read(id);
  const dropAllExcept = (ids: readonly string[]) => evidence.dropAllExcept(ids);
  const rig = new Rig(disk, {
    evidence: { keep: never, read, usedBytes: never, drop: never, dropAllExcept },
  });
  rig.eye = (need) => pictureFor(need);
  await rig.on(ALL);
  await rig.type("the total is wrong");
  // The AI got the picture from memory.
  expect(rig.ai.prompts[0]?.picture).toBeDefined();
  expect(rig.desk).toHaveLength(1);
  await rig.time.advance(11_000);
  expect(rig.said).toBe(
    "The picture could not be stored in time. Your remark is kept and is drafted without the picture.",
  );
  await rig.approve(...rig.desk);
  // "Logged" waits for the pictures to leave the disk, but not for ever.
  expect(rig.desk[0]?.status).toBe("sending");
  await rig.time.advance(10_000);
  expect(rig.desk[0]?.status).toBe("logged");
});

test("[SPD-3.c] a remark that cannot be noted on disk is drafted all the same, and the person is told the risk", async () => {
  const disk = new Disk();
  disk.remarks.isBroken = true;
  const rig = new Rig(disk);
  await rig.on();
  await rig.type("the total is wrong");
  expect(rig.replies("exploroo").map(({ text }) => text)).toContain(
    "This remark could not be noted on disk. It is drafted now, but it is lost if Exploroo closes before that.",
  );
  expect(rig.desk).toHaveLength(1);
});

test("[ISS-5.c] a draft that cannot be stored is on the desk, the AI is told, and nothing is sent until the disk works", async () => {
  const disk = new Disk();
  const rig = new Rig(disk);
  await rig.on();
  disk.drafts.isBroken = true;
  await rig.type("the total is wrong");
  expect(rig.desk).toHaveLength(1);
  expect(rig.ai.answers[0]?.text).toContain("could not be stored on disk");
  await rig.approve(...rig.desk);
  expect(rig.couriers.sent).toBe(0);
  expect(rig.desk[0]).toMatchObject({ status: "failed" });
  expect(rig.desk[0]?.problem).toContain("the disk refused to note it");
  disk.drafts.isBroken = false;
  await rig.approve(...rig.desk);
  expect(rig.desk[0]?.status).toBe("logged");
});

test("[ISS-1.a] a connector that does not say what its tool takes delays a draft, and does not stop it", async () => {
  const disk = new Disk();
  const rig = new Rig(disk);
  rig.couriers.toolSchema = never;
  await rig.on();
  await rig.type("the total is wrong");
  expect(rig.desk).toEqual([]);
  await rig.time.advance(8500);
  expect(rig.desk).toHaveLength(1);
  expect(rig.desk[0]?.preview).toContain("create_issue");
  // It is not asked again for every draft that follows.
  await rig.type("the button is cut off");
  expect(rig.desk).toHaveLength(2);
});

test("[CUS-3.a] a plug-in store that hangs, health checks that hang and a memory that fails are answered in time", async () => {
  const disk = new Disk();
  const rig = new Rig(disk, {
    plugins: { hold: never, install: never, discard: never },
    probes: { ai: never, destination: never },
    deliveredBefore: () => Promise.reject(new Error("unreadable")),
    noteDelivered: never,
  });
  rig.ai.next = [
    async function* write({ tools }) {
      const answer = await tools.call("propose_plugin", {
        id: "csv",
        label: "CSV",
        why: "Asked.",
        code: "x",
      });
      yield { type: "text", text: answer.text };
    },
  ];
  await rig.hello();
  expect(rig.state.overview.destination.health).toEqual({ ready: false, says: "Checking." });
  await rig.time.advance(9000);
  expect(rig.state.overview.destination.health.says).toBe("Exploroo could not check this.");
  await rig.start();
  await rig.type("write me a CSV export");
  await rig.time.advance(11_000);
  expect(rig.said).toBe("The disk did not answer.");
  expect(rig.asks).toEqual([]);
  await rig.type("the total is wrong");
  expect(rig.desk).toMatchObject([{ firstHere: true }]);
  await rig.approve(...rig.desk);
  await rig.time.advance(4000);
  expect(rig.desk[0]?.status).toBe("logged");
  await rig.type("the button is cut off");
  expect(rig.desk[1]?.firstHere).toBeUndefined();
});

test("[SPD-2.a] an AI that cannot even be opened is said in plain words, and the remark is kept", async () => {
  const disk = new Disk();
  const rig = new Rig(disk, { openAi: throws });
  await rig.on();
  await rig.type("the total is wrong");
  expect(rig.said).toBe(
    "Robot could not be started. Run exploroo doctor to see what is missing. Your remark is kept.",
  );
  expect(disk.remarks.disk.size).toBe(1);
});
