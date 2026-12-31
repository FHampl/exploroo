/** Which AI reads the remarks and where the issues go: what is in use, if it is healthy, and a switch. */
import type { Overview } from "@exploroo/protocol";
import { change } from "../actions.js";
import { useStore } from "../parts/context.js";
import { HealthLine } from "../parts/health.js";
import { WORDS } from "../words.js";
import { IssuePage } from "./issue-page.js";
import { PickTracker } from "./pick-tracker.js";
import { Receives } from "./receives.js";
import { Section } from "./section.js";
import { TestIssue } from "./test-issue.js";

const { settings: say } = WORDS;

type Used = Overview["ai"];
type Destination = Overview["destination"];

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
    <ul class="choices">
      {options.map(({ id, label }) => (
        <li key={id}>
          {id === used.id ? (
            <span class="choice in-use">
              {label} <span class="unseen">{say.inUse}</span>
            </span>
          ) : (
            <button
              type="button"
              class="choice"
              aria-label={say.useNamed(label)}
              onClick={() => change(store, [{ path: [setting], value: id }])}
            >
              {label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function AiChoice({ ai, isOpen }: { ai: Used; isOpen: boolean }) {
  return (
    <Section title={say.ai} now={ai.label} isReady={ai.health.ready} isOpen={isOpen}>
      <Options used={ai} setting="ai" />
      <HealthLine health={ai.health} />
    </Section>
  );
}

function Approval({ destination }: { destination: Destination }) {
  const store = useStore();
  const { approval, id } = destination;
  const says = {
    enforced: "",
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
      {says[approval] && (
        <p class="outcome">
          {says[approval]} {approval === "not-enforced" && say.destination.notEnforcedFix}
        </p>
      )}
    </>
  );
}

export function DestinationChoice({ destination, isOpen }: { destination: Destination; isOpen: boolean }) {
  return (
    <Section
      title={say.destination.title}
      now={destination.label}
      isReady={destination.health.ready}
      isOpen={isOpen}
    >
      <Options used={destination} setting="destination" />
      <HealthLine health={destination.health} />
      {destination.tracker && <TestIssue />}
      <Receives destination={destination} />
      <IssuePage key={destination.id} destination={destination} />
      <PickTracker destination={destination} />
      <Approval destination={destination} />
    </Section>
  );
}
