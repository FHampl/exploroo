/** Text that must be read exactly as it is, in a box that scrolls and that the keyboard can reach. */
import { visible } from "../safe.js";

export function CodeBox({ label, text }: { label: string; text: string }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a box that scrolls must be reachable by keyboard
    <section class="code" tabIndex={0} aria-label={label}>
      <pre>{visible(text)}</pre>
    </section>
  );
}
