/** One titled part of the settings page. */
import type { ComponentChildren } from "preact";

export function Section({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="group settings-group">
      <h3 class="label">{title}</h3>
      {children}
    </section>
  );
}
