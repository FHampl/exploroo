/** What must hold after any run, however it went. Each check gives the violations it found, in words. */
import type { Draft } from "@exploroo/protocol";
import { ALL, Rig } from "./rig.js";
import { needsPerson, type World } from "./world.js";

/** SEC-4.a and ISS-5.d: every delivery has its own approval of exactly that title. */
export function unapprovedSends(world: World): string[] {
  const approvals = [...world.approved];
  const problems: string[] = [];
  for (const delivery of world.deliveries) {
    const at = approvals.findIndex((title) => delivery.includes(title));
    if (at < 0) problems.push(`sent without its own approval: ${delivery.slice(0, 80)}`);
    else approvals.splice(at, 1);
  }
  return problems;
}

/** SPD-3.c: every remark the hub took became a draft, got an answer, is kept for a retry, or was thrown away by the person. */
export function lostRemarks(world: World): string[] {
  const { sent } = world;
  const drafted = new Set<string>();
  for (const message of sent)
    if (message.type === "draft") for (const id of message.draft.remarkIds) drafted.add(id);
  const taken = new Set<string>();
  for (const message of sent) {
    const isWords =
      message.type === "reply" && message.from === "you" && message.final && message.text !== "";
    if (isWords && message.remarkId !== undefined) taken.add(message.remarkId);
  }
  const isKept = (id: string) => world.disk.remarks.disk.has(id) || world.forgotten.has(id);
  const isSafe = (id: string) => drafted.has(id) || world.answered.has(id) || isKept(id);
  return [...taken].filter((id) => !isSafe(id)).map((id) => `lost: ${id}`);
}

/** SPD-3.a: a picture is on disk only while its remark is open or a draft that is not sent yet holds it. */
export function strayEvidence(world: World): string[] {
  const held = new Set(world.disk.remarks.disk.keys());
  for (const draft of world.rig.desk)
    if (draft.status !== "logged") for (const id of draft.remarkIds) held.add(id);
  const stray = [...world.disk.evidence.kept.values()].filter(({ remarkId }) => !held.has(remarkId));
  return stray.map(({ remarkId }) => `a picture nothing needs: ${remarkId}`);
}

/** SPD-3.b: a draft that is not sent yet still has every picture it shows. */
export function missingEvidence(world: World): string[] {
  const open = world.rig.desk.filter((draft) => draft.status !== "logged");
  const named = open.flatMap((draft) => draft.pictures.map(({ id }) => ({ id, draft: draft.id })));
  const missing = named.filter(({ id }) => !world.disk.evidence.kept.has(id));
  return missing.map(({ id, draft }) => `picture ${id} of ${draft} is gone`);
}

/** SPD-4.a: the state a surface was told last is true, and no message was malformed or too large. */
export function wrongState(world: World): string[] {
  const { rig } = world;
  const waiting = rig.desk.filter(needsPerson).length;
  const { state } = rig;
  const problems = [...rig.broken];
  if (state.waiting !== waiting)
    problems.push(`state says ${state.waiting} drafts wait, the desk has ${waiting}`);
  if ((state.state === "off") === rig.engine.isOn) problems.push(`state says ${state.state}`);
  const unexpected = rig.log.problems.filter(({ event }) => event !== "ai.event");
  return [...problems, ...unexpected.map(({ event, error }) => `${event}: ${String(error)}`)];
}

const byId = (drafts: Draft[]) => drafts.map(({ id }) => id).sort();

/** SPD-3.c: a hub that dies now takes no unsent draft with it. Checked on a copy of the disk's journal. */
export async function lostDrafts(world: World): Promise<string[]> {
  const before = world.rig.desk.filter((draft) => draft.status !== "logged");
  const kept = new Map(world.disk.drafts.disk);
  const boots = world.disk.boots;
  const after = new Rig(world.disk);
  await after.hello(ALL);
  const back = after.desk;
  after.kill();
  // The look itself must leave no trace: what it stored again is put back as it was.
  world.disk.drafts.disk.clear();
  for (const [id, entry] of kept) world.disk.drafts.disk.set(id, entry);
  world.disk.boots = boots;
  const missing = byId(before).filter((id) => !byId(back).includes(id));
  return missing.map((id) => `a draft that would not survive a crash: ${id}`);
}

/** After a tidy end nothing waits, nothing is being drafted and the disk is empty (SPD-3.a). */
export function leftovers(world: World): string[] {
  const { disk, rig } = world;
  const problems: string[] = [];
  if (disk.evidence.kept.size > 0) problems.push(`${disk.evidence.kept.size} pictures are left`);
  if (disk.drafts.disk.size > 0) problems.push(`${disk.drafts.disk.size} drafts are left on disk`);
  if (disk.remarks.disk.size > 0) problems.push(`${disk.remarks.disk.size} remarks are left on disk`);
  if (rig.state.waiting > 0 || rig.state.drafting > 0) problems.push("the state still counts work");
  return problems;
}
