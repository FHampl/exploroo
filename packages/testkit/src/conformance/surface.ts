/** Checks what a surface sent in one session: known messages only, and in an order that a hub can follow. */
import { FromSurface } from "@exploroo/protocol";

type Remark = Extract<FromSurface, { type: "remark" }>;

/** Gives every problem in words. An empty list is a surface that conforms. */
export function checkSurface(sent: readonly unknown[]): string[] {
  const problems: string[] = [];
  const open = new Map<string, { sequence: number; isVoice: boolean }>();
  let isOn = false;

  const follow = (message: Exclude<Remark, { phase: "begin" }>): string | undefined => {
    const live = open.get(message.id);
    if (!live) return `${message.phase} of a remark that is not open`;
    if (message.phase === "end" || message.phase === "cancel") open.delete(message.id);
    if (message.phase !== "audio") return undefined;
    if (!live.isVoice) return "sound in a typed remark";
    const isNext = message.sequence > live.sequence;
    live.sequence = message.sequence;
    return isNext ? undefined : "sound out of order";
  };
  const begin = ({ id, mode }: Extract<Remark, { phase: "begin" }>): string | undefined => {
    if (!isOn) return "a remark while no session is on";
    open.set(id, { sequence: -1, isVoice: mode === "voice" });
    return undefined;
  };
  const check = (message: FromSurface): string | undefined => {
    if (message.type === "session") isOn = message.action === "start";
    if (message.type === "journey" && !isOn) return "a journey while no session is on";
    if (message.type !== "remark") return undefined;
    return message.phase === "begin" ? begin(message) : follow(message);
  };

  if ((sent[0] as { type?: unknown } | undefined)?.type !== "hello")
    problems.push("The first message is not hello");
  for (const [index, one] of sent.entries()) {
    const { data, error } = FromSurface.safeParse(one);
    const problem = data ? check(data) : error.message;
    if (problem) problems.push(`Message ${index + 1}: ${problem}`);
  }
  for (const id of open.keys()) problems.push(`Remark ${id} never ended`);
  return problems;
}
