/** Reads the few colours the worker paints with from the design tokens, because a canvas knows no style sheet. */
import tokens from "../design/tokens.css" with { type: "text" };
import type { Colours } from "./paint.js";

function token(name: string): string {
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(tokens)?.[1];
  if (!value) throw new Error(`The design tokens have no ${name}.`);
  return value;
}

export const COLOURS: Colours = { ink: token("ink"), paper: token("paper"), redPen: token("red-pen") };
