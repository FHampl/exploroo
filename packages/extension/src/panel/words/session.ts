/** The words of a session: states, start, conversation, listening and typing. */
import type { AskMessage, Kind, Priority, StateName } from "@exploroo/protocol";
import { count, drafts } from "./count.js";

export const SESSION_WORDS = {
  state: {
    off: "off",
    on: "on",
    listening: "listening",
    thinking: "thinking",
    waiting: "waiting for you",
  } satisfies Record<StateName, string>,
  connecting: "connecting",
  notConnected: "not connected",
  kinds: { bug: "Bug", improvement: "Improvement", question: "Question" } satisfies Record<Kind, string>,
  priorities: { low: "low", normal: "normal", high: "high", urgent: "urgent" } satisfies Record<
    Priority,
    string
  >,
  copy: "Copy",
  copied: "Copied",

  bar: {
    settings: "Settings",
    stop: "Stop",
    steps: (amount: number) => count(amount, "step"),
    conversation: "Conversation",
  },

  news: {
    draft: (kind: Kind, title: string, waiting: number) =>
      `New draft, ${kind}: ${title}. ${drafts(waiting)} waiting for you.`,
    logged: (title: string) => `Logged: ${title}`,
    failed: (title: string, reason: string) => `Not logged: ${title}. ${reason} The draft is safe here.`,
    unknown: (title: string) =>
      `No answer came back for: ${title}. Check the tracker before sending it again.`,
    changed: (title: string) => `The draft changed: ${title}`,
    ask: (kind: AskMessage["kind"], title: string) =>
      `${kind === "question" ? "One question" : "Needs your approval"}: ${title}`,
  },

  off: {
    lead: "Nothing is captured while this is off.",
    willUse: "This session will use",
    site: "Site",
    ai: "AI",
    issues: "Issues",
    voice: "Voice",
    noPage: "Open the app you want to test in this tab.",
    icon: "Press the Exploroo icon in the browser's toolbar, so it can see which site this is.",
    issuesGo: {
      enforced: "after your OK",
      "not-enforced": "approval is not enforced",
      off: "without asking you",
    },
    onDevice: (language: string) => `${language}, on this device`,
    change: "Change any of these",
    start: "Start session",
    starting: "Starting",
    willAsk: (site: string) => `Chrome will ask once if Exploroo may see ${site}. It sees no other site.`,
    refused:
      "Chrome did not get your permission for this site, so nothing started. Press Start session to be asked again.",
    notHere: "A session cannot run on this page. Open the app you want to test, then start.",
    whileOn: "While it is on",
    facts: [
      "It follows the pages you open and what you click.",
      "It notes the errors the page reports.",
      "It never reads passwords, tokens or payment fields.",
      "A red dot stays on screen the whole time.",
    ],
  },

  outside: {
    site: "This site is not part of the session",
    tab: "This tab is not part of the session",
    nothing: "Nothing is captured here, so talking and pointing are off.",
    news: "This tab is not part of the session. Nothing is captured here.",
    allowSite: "Allow this site",
    allowPage: "Allow this page",
    icon: "Press the Exploroo icon in the browser's toolbar. The button to allow this page then appears here.",
    cannot: "A session cannot run on this page. Go back to the app you test.",
    refused:
      "Chrome did not get your permission for this site, so it was not added. Add it again to be asked again.",
    notHere: "This page cannot be added. Open the app you want to test in this tab.",
  },

  link: {
    connecting: "Connecting to Exploroo on this computer.",
    missingLead: "One step is left: connect this panel to your computer.",
    missingWhy: "Exploroo keeps your session on your own computer. This panel cannot find it there yet.",
    missingSteps: "Do this once",
    missingRun: "Open a terminal and run",
    missingBack: "Come back here. The panel connects on its own.",
    missingHelp: "Did that already? This says what is missing:",
    setup: "exploroo setup",
    doctor: "exploroo doctor",
    nothingLost: "Nothing is captured until it is connected.",
    again: "Try again now",
    lostTitle: "The connection to Exploroo was lost",
    lostSafe:
      "Drafts waiting for you are safe on this computer. Nothing new is captured until the connection is back.",
    lostNext: "It tries again on its own.",
  },

  health: {
    ready: "Ready",
    notReady: "Not ready",
    install: "Install the voice",
    natural: (megabytes: number) =>
      `Replies are read by your browser's voice. A natural one is a download of ${megabytes} MB, once.`,
    installNatural: "Get the natural voice",
    installing: (percent: number) => `Installing the voice, ${percent}%`,
  },

  first: {
    lead: "Say what you see, the way you would tell a colleague.",
    title: "Your first remark",
    steps: [
      "Press Start listening below and talk. Press it again to stop.",
      "To mark the thing you mean, turn Point on and click it. It gets a number.",
      "Pause. The draft appears here, and you can approve it by saying “approve it”.",
    ],
    typing: "Prefer typing? Press Point, click the thing, and write.",
    promise: "Nothing is logged until you approve it.",
  },

  talk: {
    youSaid: "You said",
    youWrote: "You wrote",
    exploroo: "Exploroo",
    aloud: "Exploroo, said aloud",
    thinking: (amount: number) =>
      amount > 1
        ? `Your AI is reading ${amount} remarks. Keep testing.`
        : "Your AI is reading the remark. Keep testing.",
    latest: "Go to the latest",
    retry: "Try again",
    forget: "Throw it away",
    undo: "Undo",
    undoOf: (what: string) => `Undo: ${what}`,
  },

  listening: {
    saying: "You are saying",
    start: "Go ahead, say what you see.",
    hears: "The microphone hears you",
    silent: "The microphone is open. It has not heard anything yet.",
    marked: "Marked while you talk",
    noMarks: "Click the thing you mean while you talk. It gets a number.",
    holding: "Release the talk key to send. Press Esc to throw it away.",
    private: "Your voice stays on this device. Only these words go to your AI.",
    throwAway: "Throw away",
  },

  presence: {
    ready: "Listening. Say what you see, then pause. Clicks work as usual; turn Point on to mark.",
    pointing: "Listening. Click the thing you mean and say what you see, then pause.",
    speaking: "Exploroo is talking.",
    speakingOver: "Exploroo is talking. Speak up to interrupt it.",
    skip: "Skip",
  },

  input: {
    start: "Start listening",
    stop: "Stop listening",
    listening: "Listening",
    release: "release to send",
    remark: "Type a remark",
    placeholder: "or type a remark",
    answer: "or type it",
    correct: "or correct it",
    point: "Point",
    pointing: "Click things in the app to mark them.",
    send: "Send",
    clear: "Throw away",
    marks: "Marks in this remark",
    remove: (number: number, name: string) => `Remove mark ${number}, ${name}`,
    corrects: "Corrects the draft",
    answers: "Answers",
    isNew: "This is a new remark.",
    newInstead: "New remark instead",
    correctInstead: "Correct the draft instead",
    answerInstead: "Answer the question instead",
    microphone:
      "Chrome did not give Exploroo the microphone, so nothing was recorded. Allow it in Chrome's site settings for this extension, or type your remark.",
    noPage:
      "Exploroo cannot see a page in this tab. Your text is still here. Go back to the app you test, then send it.",
  },
} as const;
