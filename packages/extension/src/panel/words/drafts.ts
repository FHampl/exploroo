/** The words around drafts, approvals and logged issues. */
import type { Trouble } from "@exploroo/protocol";
import { count, drafts } from "./count.js";

const PARTS = {
  title: "the title",
  kind: "the kind",
  happened: "what happened",
  expected: "what was expected",
  steps: "the steps",
  priority: "the priority",
  labels: "the labels",
  evidence: "the evidence",
  destination: "where it goes",
  exact: "the exact text to be sent",
};
const listed = new Intl.ListFormat("en", { type: "conjunction" });

const TROUBLE: Record<Trouble["kind"], [string, string]> = {
  request: ["failed request", "failed requests"],
  console: ["console error", "console errors"],
  uncaught: ["uncaught error", "uncaught errors"],
};

const thePictures = (amount: number) => (amount === 1 ? "the picture" : `the ${amount} pictures`);

const thePicturesAre = (amount: number) => (amount === 1 ? "The picture is" : `The ${amount} pictures are`);

export const DRAFT_WORDS = {
  draft: {
    position: (at: number, of: number) => `draft ${at} of ${of}`,
    happened: "Happened",
    expected: "Expected",
    path: "Path",
    evidence: "Evidence",
    stays: "Stays here",
    priority: "Priority",
    labels: "Labels",
    none: "No picture and no errors.",
    pictures: (amount: number) => count(amount, "picture"),
    trouble: (kind: Trouble["kind"], amount: number) => count(amount, ...TROUBLE[kind]),
    picture: (at: number, of: number) => `Picture ${at} of ${of}, as it was when you spoke`,
    fetching: "Getting the picture",
    noPicture: "No answer came. Press the picture again.",
    fullSize: "Open full size",
    download: "Download",
    close: "Close",
    closes: (picture: string) => `Close: ${picture}`,
    everything: "Page, elements and errors",
    everythingAndText: "Everything, with what will be sent",
    everythingSent: "Everything, with the exact text",
    page: "Page",
    elements: "Marked",
    errors: "Errors",
    sent: "What will be sent",
    preview: "Exactly what will be sent",
    wasSent: "What was sent",
    wasPreview: "Exactly what was sent",
    fullRequest: "The full request",
    more: (amount: number) => `${count(amount, "more character")}`,
    firstHere: (place: string) => `This is the first issue to ${place}, so look at it once.`,
    noPreview: "The exact text has not arrived yet.",
    goesTo: (place: string) => `Goes to ${place}.`,
    orSay: "Or say “approve it”, “dismiss it” or “next one”.",
    notEnforced: (place: string) =>
      `Your AI can log to ${place} without your OK, because it does not ask before it uses a tool.`,
    notEnforcedFix:
      "Remove its always-allow rule for that connector, or let Exploroo hold the connector in Settings.",
    changed: "Changed just now:",
    changedParts: (parts: (keyof typeof PARTS)[]) =>
      `${listed.format(parts.map((part) => PARTS[part]))}. Read it again before you approve it.`,
    leftOut: "Characters that cannot be seen were left out.",
    approve: "Approve",
    again: "Send again",
    edit: "Edit",
    dismiss: "Dismiss",
    sending: (place: string) => `Sending to ${place}`,
    failed: "Not logged. The draft is safe here.",
    test: "This is a test issue. Approve it to see that it arrives, then delete it there.",
    unknown: (place: string) => `No answer came back from ${place}, so it may be logged already.`,
    unknownNext: "Look there first. If it is missing, send it again. If it is there, dismiss this draft.",
    saving: "Saving your change",
    save: "Save",
    cancel: "Cancel",
    title: "Title",
    kind: "Kind",
    steps: "Steps, one on each line",
    labelsHint: "Labels, with commas between",
    tooShort: "A draft needs a title of at least 3 letters, and what happened.",
    moved: "This draft changed while you were editing. Saving puts your version in its place.",
  },

  wanted: {
    title: (place: string) => `What ${place} wants to know`,
    choose: "Choose one",
    nothing: "Choose or type a value first.",
    keep: "Use this for every issue",
    stays: (place: string) =>
      `Nothing is sent yet. You can change it later in Settings, under What ${place} receives.`,
    finding: (place: string) => `Finding where ${place} takes this. It can need some seconds.`,
    filled: (values: string) => `Filled in now: ${values}.`,
    value: (name: string, value: string) => `${name} is ${value}`,
    next: "Look at what will be sent, then send it again.",
    answered: (place: string) => `What ${place} answered`,
  },

  waiting: {
    title: "Waiting for you",
    drafts,
    /** Says "all" and "both" only when nothing is left out. */
    all: (amount: number, of: number) => {
      if (amount < of) return `Approve ${amount} of ${of}`;
      if (amount === 1) return "Approve";
      return amount === 2 ? "Approve both" : `Approve all ${amount}`;
    },
    look: (amount: number) =>
      `${drafts(amount)} left out: the first to a new place. Open it to see the exact text.`,
    oneByOne: "One by one",
    openIt: "Open it",
    choose: "Choose several",
    chosen: (amount: number) => `${amount} chosen`,
    approve: (amount: number) => `Approve ${amount}`,
    merge: "Merge into one",
    dismiss: (amount: number) => `Dismiss ${amount}`,
    done: "Done",
    states: {
      failed: "not logged",
      unknown: "unclear",
      sending: "sending",
      changed: "changed just now",
      look: "first to a new place",
    },
  },

  logged: {
    title: "Logged",
    more: (amount: number) => `${amount} more`,
    open: "Open it there",
    opens: (title: string, where: string) => `Open it there: ${title}, at ${where}`,
    openFile: "Open the file",
    opensFile: (title: string, path: string) => `Open the file: ${title}, in ${path}`,
    handedOver: "Evidence handed over, then deleted from this computer.",
    beside: (amount: number) =>
      amount === 1 ? "The picture lies beside the file." : "The pictures lie beside the file.",
    showPictures: (amount: number) => `Open the folder with ${thePictures(amount)}`,
    showsPictures: (amount: number, title: string) => `Open the folder with ${thePictures(amount)}: ${title}`,
    picturesStay: (amount: number, place: string) =>
      `${thePicturesAre(amount)} not in ${place} yet. ${amount === 1 ? "It stays" : "They stay"} in the folder for 7 days.`,
    picturesYours: (amount: number) =>
      `${amount === 1 ? "The picture stays" : "The pictures stay"} in the folder for 7 days, for you to upload.`,
  },

  upload: {
    press: (amount: number) => `Upload ${thePictures(amount)}`,
    presses: (amount: number, title: string) => `Upload ${thePictures(amount)}: ${title}`,
    looking: (place: string) => `Looking up how ${place} takes pictures. It can need a minute.`,
    answerFirst: "This needs your OK. Answer the card in this panel, and the upload starts.",
    sending: (amount: number, place: string) => `Uploading ${thePictures(amount)} to ${place}`,
    done: (amount: number, place: string) =>
      `${thePicturesAre(amount)} in ${place}. The copy on this computer is deleted after 7 days.`,
    failed: (amount: number, place: string) =>
      `${amount === 1 ? "The picture is not" : "Not all pictures are"} in ${place}. The issue is logged, and ${amount === 1 ? "the picture is" : "the pictures are"} safe in the folder.`,
    again: "Try again",
    againFor: (title: string) => `Try again to upload: ${title}`,
  },

  change: {
    read: "What was sent",
    reads: (title: string) => `What was sent: ${title}`,
    edit: "Edit",
    edits: (title: string) => `Edit the logged issue: ${title}`,
    form: "Edit the logged issue",
    save: (place: string) => `Save in ${place}`,
    asksOnce: (place: string) =>
      `At the first Edit, Exploroo looks up how ${place} changes an issue and asks for your OK.`,
    looking: (place: string) => `Looking up how ${place} changes an issue. It can need a minute.`,
    answerFirst: "This needs your OK. Answer the card in this panel, and the text opens here.",
    first: (place: string) =>
      `This is the first change in ${place}, so look at it once. Nothing is sent yet.`,
    preview: "Exactly what will be sent",
    send: "Send the change",
    sending: (place: string) => `Saving the change in ${place}`,
    done: (place: string) => `Changed in ${place}.`,
    failed: (place: string) => `Not changed. The issue in ${place} is as it was, and your text is safe here.`,
    unknown: (place: string) => `No clear answer came back from ${place}. Your text is safe here.`,
    editAgain: "Edit again",
    letGo: "Discard",
    latest: "The latest change",
    latestPreview: "Exactly what the latest change sent",
    stays: (place: string, parts: (keyof typeof PARTS)[]) =>
      `${place} has no field for ${listed.format(parts.map((part) => PARTS[part]))}, so that stays there as it was.`,
  },

  disk: {
    on: (used: string, cap: string, waiting: number) =>
      `on disk: ${used} MB of ${cap} MB${waiting > 0 ? `, for ${count(waiting, "waiting draft")}` : ""}`,
    idle: "nothing running",
    empty: "nothing on disk",
    kept: (used: string, waiting: number) =>
      `${used} MB on disk${waiting > 0 ? `, for ${count(waiting, "waiting draft")}` : ""}`,
  },

  ask: {
    needsApproval: "Needs your approval",
    show: "Show the card",
    shows: (title: string) => `Show the card: ${title}`,
    question: "One question",
    why: "Why ask",
    before: "Before",
    after: "After",
    receives: "It receives",
    runs: "Runs",
    moments: {
      remark: (tool: string) => `with every remark: ${tool}`,
      issue: (tool: string) => `when you approve an issue for it: ${tool}`,
      logged: (tool: string) => `after every logged issue: ${tool}`,
    },
    runsNever: "only when your AI calls it",
    addsPlace: "Approving also adds it as a place for issues.",
    mayCall: "It may call",
    reaches: "It can use the network, so it can send what it receives anywhere.",
    nothing: "nothing",
    code: "The code",
    approve: "Approve",
    install: "Approve and install",
    decline: "Decline",
    yoursAlone: "The AI cannot approve this for itself.",
    type: "Type the answer",
    skip: "Skip it",
    talkToo: "Or press Start listening and say it.",
    value: { nothing: "not set", on: "on", off: "off" },
  },
} as const;
