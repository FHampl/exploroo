/** The hand-drawn line beside your words: it rises with your voice and rests when you are quiet (TLK-7.f). */
import { Drawing } from "../../design/icons.js";
import { useStore } from "./context.js";

/** Never flatter than this while there is sound, so a soft voice shows too. */
const LEAST = 0.3;

export function Wave() {
  const level = useStore().level.value;
  if (level <= 0) {
    return (
      <div class="wave">
        <Drawing of="quiet" />
      </div>
    );
  }
  return (
    <div class="wave wave-live" style={{ "--level": String(LEAST + (1 - LEAST) * level) }}>
      <Drawing of="heard" />
    </div>
  );
}
