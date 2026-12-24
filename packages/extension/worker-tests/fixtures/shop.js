/** Adds the two frames, because their address depends on the port, and counts the clicks that reach the app. */
const main = document.querySelector("main");
const frames = { foreign: location.origin.replace("//a.", "//b."), own: location.origin };
for (const [id, origin] of Object.entries(frames)) {
  const frame = document.createElement("iframe");
  frame.id = id;
  frame.src = `${origin}/inner.html`;
  main.append(frame);
}
globalThis.clicks = 0;
document.querySelector("#save").addEventListener("click", () => {
  globalThis.clicks += 1;
});
