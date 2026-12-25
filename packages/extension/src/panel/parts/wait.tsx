/** Something is being fetched or read: three moving dots and what it is. */
import { Dots } from "../../design/signs.js";

export function Wait({ text }: { text: string | undefined }) {
  return (
    // Always there, so that a screen reader hears the words when they come.
    <p class={text ? "thinking" : ""} role="status">
      {text && <Dots />}
      {text && <span>{text}</span>}
    </p>
  );
}
