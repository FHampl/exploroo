/** Which AI reads the remarks and where the issues go: what is in use, if it is healthy, and a switch. */
import type { Overview } from "@exploroo/protocol";
import { Drawing } from "../../design/icons.js";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { WORDS } from "../words.js";
import { Section } from "./section.js";

const { settings: say } = WORDS;

type Used = Overview["ai"];
type Destination = Overview["destination"];

export function Health({ health }: { health: Used["health"] }) {
  return (
    <p class={health.ready ? "note" : "health"}>
      <strong>{health.ready ? say.ready : say.notReady}.</strong> {health.says} {health.fix}
    </p>
  );
}

function Options({
  used,
  setting,
}: {
  used: Pick<Used, "id" | "label" | "options">;
  setting: "ai" | "destination";
}) {
  const store = useStore();
  const options = used.options.some(({ id }) => id === used.id) ? used.options : [used, ...used.options];
  return (
    <ul class="rows">
      {options.map(({ id, label }) => (
        <li key={id} class="option">
          <span>{label}</span>
          {id === used.id ? (
            <span class="in-use">
              <Drawing of="tick" /> {say.inUse}
            </span>
          ) : (
            <button
              type="button"
              class="link"
              aria-label={say.useNamed(label)}
              onClick={() => change(store, [{ path: [setting], value: id }])}
            >
              {say.use}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function AiChoice({ ai }: { ai: Used }) {
  return (
    <Section title={say.ai.title}>
      <Options used={ai} setting="ai" />
      <Health health={ai.health} />
      <p class="note">{say.ai.how}</p>
    </Section>
  );
}

function Approval({ destination }: { destination: Destination }) {
  const store = useStore();
  const { approval, id } = destination;
  const says = {
    enforced: say.destination.enforced,
    off: say.destination.off,
    "not-enforced": say.destination.notEnforced,
  };
  const setApproval = (value: boolean) => change(store, [{ path: ["destinations", id, "approval"], value }]);
  return (
    <>
      <label class="check">
        <input
          type="checkbox"
          checked={approval !== "off"}
          onChange={(event) => setApproval(event.currentTarget.checked)}
        />
        {say.destination.approval}
      </label>
      <p class={approval === "enforced" ? "note" : "outcome"}>
        {says[approval]} {approval === "not-enforced" && say.destination.notEnforcedFix}
      </p>
    </>
  );
}

export function DestinationChoice({ destination }: { destination: Destination }) {
  return (
    <Section title={say.destination.title}>
      <Options used={destination} setting="destination" />
      <Health health={destination.health} />
      <Approval destination={destination} />
    </Section>
  );
}
