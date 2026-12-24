/** A command to run in a terminal, with a button that copies it. */
import { useSignal } from "@preact/signals";
import { WORDS } from "../words.js";

export function Command({ text }: { text: string }) {
  const isCopied = useSignal(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    isCopied.value = true;
  };
  return (
    <div class="command">
      <code>{text}</code>
      <button type="button" class="side" onClick={copy}>
        <span aria-live="polite">{isCopied.value ? WORDS.copied : WORDS.copy}</span>
        <span class="unseen"> {text}</span>
      </button>
    </div>
  );
}
