/** What to show when the hub is not there: how to connect it the first time, and what is safe when it is lost. */
import { Command } from "../parts/command.js";
import { useStore } from "../parts/context.js";
import { WORDS } from "../words.js";

const { link } = WORDS;

export function Connecting() {
  return <p class="lead">{link.connecting}</p>;
}

export function HubMissing() {
  const { host } = useStore();
  return (
    <>
      <p class="lead">{link.missingLead}</p>
      <p>{link.missingWhy}</p>
      <section class="group">
        <h2 class="label">{link.missingSteps}</h2>
        <ol class="steps">
          <li>
            {link.missingRun}
            <Command text={link.setup} />
          </li>
          <li>{link.missingBack}</li>
        </ol>
      </section>
      <button type="button" class="main wide" onClick={() => host.reconnect()}>
        {link.again}
      </button>
      <section class="group">
        <p>{link.missingHelp}</p>
        <Command text={link.doctor} />
      </section>
      <p class="note">{link.nothingLost}</p>
    </>
  );
}

export function ConnectionLost() {
  const { host } = useStore();
  return (
    <section class="notice">
      <h2 class="notice-title">{link.lostTitle}</h2>
      <p>{link.lostSafe}</p>
      <p>
        {link.lostNext}{" "}
        <button type="button" class="link" onClick={() => host.reconnect()}>
          {link.again}
        </button>
      </p>
    </section>
  );
}
