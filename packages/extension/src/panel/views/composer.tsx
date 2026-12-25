/** The bottom of the sheet: hold to talk, point at things, or type a remark with its marks. */
import { useLayoutEffect, useRef } from "preact/hooks";
import { Drawing } from "../../design/icons.js";
import { MarkTag } from "../../design/kind.js";
import { clearTyped, correctDraft, removeMark, sayNew, sendTyped } from "../actions.js";
import type { Capture } from "../link.js";
import { useStore } from "../parts/context.js";
import { Wave } from "../parts/wave.js";
import {
  aboutOf,
  canAct,
  canCapture,
  hasTypedWords,
  isHandsFree,
  isListening,
  openQuestion,
  type Store,
} from "../store.js";
import { WORDS } from "../words.js";
import { TalkButton, TalkTimer } from "./talk-button.js";

export const REMARK_FIELD = "remark";
const ABOUT = "remark-about";
const { input: say } = WORDS;

const marksOf = (store: Store) => (store.capture.value?.mode === "text" ? store.capture.value.marks : []);

/** Before it is sent: a new remark, a correction or an answer, and one press to make it the other. */
function About() {
  const store = useStore();
  const about = aboutOf(store);
  const question = openQuestion(store);
  const draft = store.selected.value;
  if (!store.typed.value || !(question || draft)) return null;
  const choose = (choice: () => void) => () => {
    choice();
    document.getElementById(REMARK_FIELD)?.focus();
  };
  const answer = () => (store.isNewRemark.value = false);
  const says = {
    ask: `${say.answers} “${question?.title}”`,
    draft: `${say.corrects} “${draft?.text.title}”`,
    new: say.isNew,
  };
  return (
    <div class="about">
      <p class="note" id={ABOUT}>
        {says[about?.kind ?? "new"]}
      </p>
      {about ? (
        <button type="button" class="link" onClick={choose(() => sayNew(store))}>
          {say.newInstead}
        </button>
      ) : (
        <button type="button" class="link" onClick={choose(question ? answer : () => correctDraft(store))}>
          {question ? say.answerInstead : say.correctInstead}
        </button>
      )}
    </div>
  );
}

function Marks() {
  const store = useStore();
  const marks = marksOf(store);
  if (marks.length === 0) return null;
  return (
    <ul class="mark-chips" aria-label={say.marks}>
      {marks.map(({ number, target }) => (
        <li key={number}>
          <button
            type="button"
            class="chip"
            aria-label={say.remove(number, target.name)}
            onClick={() => removeMark(store, number)}
          >
            <MarkTag number={number} />
            <span class="chip-name">{target.name || target.role}</span>
            <Drawing of="cross" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function placeholderFor(store: Store): string {
  const about = aboutOf(store);
  if (about?.kind === "ask") return say.answer;
  return about ? say.correct : say.placeholder;
}

function RemarkField() {
  const store = useStore();
  const field = useRef<HTMLTextAreaElement>(null);
  const text = store.typed.value;
  useLayoutEffect(() => {
    const element = field.current;
    if (!element || document.activeElement !== element || element.selectionStart === store.caret.at) return;
    element.setSelectionRange(store.caret.at, store.caret.at);
  }, [text, store]);
  const rememberCaret = (element: HTMLTextAreaElement) => {
    store.caret.at = element.selectionStart;
  };
  return (
    <>
      <label for={REMARK_FIELD} class="unseen">
        {say.remark}
      </label>
      <textarea
        ref={field}
        id={REMARK_FIELD}
        aria-describedby={ABOUT}
        rows={1}
        maxLength={8000}
        placeholder={placeholderFor(store)}
        value={text}
        onInput={(event) => {
          rememberCaret(event.currentTarget);
          store.typed.value = event.currentTarget.value;
        }}
        onSelect={(event) => rememberCaret(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
          event.preventDefault();
          sendTyped(store);
        }}
      />
    </>
  );
}

function PointSwitch() {
  const store = useStore();
  const isPointing = store.pointing.value;
  return (
    <button
      type="button"
      class="point"
      aria-pressed={isPointing}
      disabled={!canCapture(store)}
      onClick={() => store.host.setPointing(!isPointing)}
    >
      <Drawing of="point" />
      <span>{say.point}</span>
    </button>
  );
}

/** Under way while listening stays on: the wave, the switch for marking, and what a click does now. */
function HandsFree({ capture }: { capture: Capture }) {
  const store = useStore();
  return (
    <>
      <Wave />
      <p class="note">{store.pointing.value ? say.pointing : say.handsFree}</p>
      <div class="bar-row">
        <TalkButton />
        <PointSwitch />
        <TalkTimer capture={capture} />
      </div>
    </>
  );
}

function Typing({ isWriting }: { isWriting: boolean }) {
  const store = useStore();
  return (
    <>
      <PointSwitch />
      <RemarkField />
      {isWriting && (
        <div class="send">
          <button type="button" class="link" onClick={() => clearTyped(store)}>
            {say.clear}
          </button>
          {hasTypedWords(store) && (
            <button
              type="button"
              class="main"
              disabled={!canAct(store) || !store.typed.value.trim()}
              onClick={() => sendTyped(store)}
            >
              {say.send}
            </button>
          )}
        </div>
      )}
    </>
  );
}

function OneRemark() {
  const store = useStore();
  const capture = store.capture.value;
  const isOpen = isListening(store);
  const isWriting = !isOpen && (store.typed.value !== "" || marksOf(store).length > 0);
  return (
    <footer class="bar">
      {store.notice.value && <p role="alert">{store.notice.value}</p>}
      {!isOpen && <About />}
      {!isOpen && <Marks />}
      {!isOpen && store.pointing.value && !store.isOutside.value && !isWriting && (
        <p class="note">{say.pointing}</p>
      )}
      <div class={isWriting ? "bar-row bar-writing" : "bar-row"}>
        {(isOpen || !hasTypedWords(store)) && <TalkButton />}
        {isOpen && capture ? <TalkTimer capture={capture} /> : <Typing isWriting={isWriting} />}
      </div>
    </footer>
  );
}

export function Composer() {
  const store = useStore();
  const capture = store.capture.value;
  if (!capture || !isHandsFree(store)) return <OneRemark />;
  return (
    <footer class="bar">
      {store.notice.value && <p role="alert">{store.notice.value}</p>}
      <HandsFree capture={capture} />
    </footer>
  );
}
