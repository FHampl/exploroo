/** One line of the settings: what it is and how it is now. Pressing it opens its part and closes the other one. */
import type { ComponentChildren } from "preact";
import { WORDS } from "../words.js";

export interface SectionProps {
  title: string;
  /** How it is set now, in a few words. */
  now?: string | undefined;
  /** False says so on the closed line. */
  isReady?: boolean;
  /** Only where it starts. After that the person opens and closes. */
  isOpen?: boolean;
  children: ComponentChildren;
}

export function Section({ title, now, isReady = true, isOpen = false, children }: SectionProps) {
  return (
    <details class="setting" name="setting" open={isOpen}>
      <summary>
        <span>{title}</span>
        {isReady ? (
          <span class="setting-now">{now}</span>
        ) : (
          <strong class="setting-now">{WORDS.health.notReady}</strong>
        )}
      </summary>
      <div class="flow-tight">{children}</div>
    </details>
  );
}
