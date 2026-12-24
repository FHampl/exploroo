/** The first minute of the first session, in three steps, so no manual is needed. */
import { WORDS } from "../words.js";

const { first } = WORDS;

export function FirstRemark() {
  return (
    <>
      <p class="lead">{first.lead}</p>
      <section class="group">
        <h2 class="label">{first.title}</h2>
        <ol class="steps">
          {first.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
      <p>{first.typing}</p>
      <p class="note">{first.promise}</p>
    </>
  );
}
