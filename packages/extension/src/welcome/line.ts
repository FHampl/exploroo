/** What the tab that asks for the microphone tells the worker. */
export const WELCOME_PORT = "welcome";
export const WELCOME_PAGE = "welcome.html";

export type FromWelcome =
  | { type: "answer"; granted: boolean }
  /** The person wants to go on testing. */
  | { type: "back" };
