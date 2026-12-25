/** The words of the tab that asks for the microphone. */
export const WELCOME_WORDS = {
  label: "One permission",
  ask: {
    title: "Exploroo needs your microphone once",
    body: "You talk while you test. For that your browser must let this extension use the microphone. It asks only here, and only once.",
    next: "Press the button, then choose to allow it while you visit.",
    button: "Allow the microphone",
  },
  asking: "Your browser is asking now. Look for its question near the address bar.",
  facts: [
    "The microphone is open only while you make a remark.",
    "Your voice becomes text on this computer. No sound leaves it.",
    "Without a microphone you can type every remark.",
  ],
  granted: {
    title: "The microphone is ready",
    body: "Press Start listening in the panel, or Alt+T in the app, and say what you see. On a Mac it is Option+T.",
    button: "Back to the app",
  },
  refused: {
    title: "The browser did not give Exploroo the microphone",
    body: "Nothing was recorded. You can type your remarks without it.",
    next: "To talk, press the icon at the left end of the address bar above, allow the microphone, and try again. If it is allowed there, check in your computer's privacy settings that this browser may use it.",
    button: "Try again",
    back: "Back to the app",
  },
} as const;
