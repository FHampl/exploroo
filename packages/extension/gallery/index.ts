/** Lists every state of the panel, each in its own frame. */
import { STATES } from "./states.js";

const list = document.getElementById("states");
for (const name of Object.keys(STATES)) {
  const figure = document.createElement("figure");
  const caption = document.createElement("figcaption");
  const frame = document.createElement("iframe");
  caption.textContent = name;
  frame.title = name;
  frame.src = `state.html#${name}`;
  figure.append(caption, frame);
  list?.append(figure);
}
