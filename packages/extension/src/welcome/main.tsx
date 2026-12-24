/** The one tab of Exploroo: a panel cannot show the browser's question for the microphone, so this tab does. */
import { signal } from "@preact/signals";
import { render } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { Logo } from "../design/logo.js";
import { type FromWelcome, WELCOME_PORT } from "./line.js";
import { WELCOME_WORDS as WORDS } from "./words.js";

type Step = "ask" | "asking" | "granted" | "refused";

const step = signal<Step>("ask");

function tell(message: FromWelcome): void {
  port.postMessage(message);
}

let port = connect();

function connect(): chrome.runtime.Port {
  const opened = chrome.runtime.connect({ name: WELCOME_PORT });
  opened.onDisconnect.addListener(() => {
    if (chrome.runtime?.id) port = connect();
  });
  return opened;
}

async function ask(): Promise<void> {
  step.value = "asking";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // Only the permission was wanted. Nothing is listened to here.
    for (const track of stream.getTracks()) track.stop();
    step.value = "granted";
  } catch {
    step.value = "refused";
  }
  tell({ type: "answer", granted: step.value === "granted" });
}

function Ask({ isAsking }: { isAsking: boolean }) {
  return (
    <section class="part">
      <p>{WORDS.ask.body}</p>
      <p>{WORDS.ask.next}</p>
      <button type="button" class="main" disabled={isAsking} onClick={ask}>
        {WORDS.ask.button}
      </button>
      <p class="note" role="status">
        {isAsking ? WORDS.asking : ""}
      </p>
    </section>
  );
}

function Granted() {
  return (
    <section class="part">
      <p>{WORDS.granted.body}</p>
      <button type="button" class="main" onClick={() => tell({ type: "back" })}>
        {WORDS.granted.button}
      </button>
    </section>
  );
}

function Refused() {
  return (
    <section class="part">
      <p>{WORDS.refused.body}</p>
      <p>{WORDS.refused.next}</p>
      <div class="buttons">
        <button type="button" class="main" onClick={ask}>
          {WORDS.refused.button}
        </button>
        <button type="button" class="side" onClick={() => tell({ type: "back" })}>
          {WORDS.refused.back}
        </button>
      </div>
    </section>
  );
}

function Welcome() {
  const title = useRef<HTMLHeadingElement>(null);
  const now = step.value;
  const hasAnswer = now === "granted" || now === "refused";
  // The answer takes the place of the button that had the focus.
  useEffect(() => {
    if (hasAnswer) title.current?.focus();
  }, [hasAnswer]);
  return (
    <>
      <Logo />
      <div>
        <p class="label">{WORDS.label}</p>
        <h1 ref={title} tabIndex={-1}>
          {now === "granted" || now === "refused" ? WORDS[now].title : WORDS.ask.title}
        </h1>
      </div>
      {!hasAnswer && <Ask isAsking={now === "asking"} />}
      {now === "granted" && <Granted />}
      {now === "refused" && <Refused />}
      <ul class="facts">
        {WORDS.facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </>
  );
}

const root = document.getElementById("welcome");
if (root) {
  void navigator.permissions.query({ name: "microphone" }).then(({ state }) => {
    if (state !== "prompt") step.value = state === "granted" ? "granted" : "refused";
    render(<Welcome />, root);
  });
}
