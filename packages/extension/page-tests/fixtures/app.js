/** A small app: routes without loading, forms, fields, and errors on request. */
window.seen = [];
for (const type of ["keydown", "keyup", "click", "pointerdown"])
  document.addEventListener(type, (event) => window.seen.push(event.key ?? type), true);

const byName = (name) => document.querySelector(`[data-t=${name}]`);

addEventListener("hashchange", () => {
  document.title = "New order";
});
byName("route").addEventListener("click", () => {
  history.pushState({}, "", "/reports/7?token=hush#part");
  setTimeout(() => {
    document.title = "Report 7";
  }, 20);
});
document.querySelector("#search").addEventListener("submit", (event) => event.preventDefault());

window.breakThings = () => {
  console.error("Could not save %s", "order 7", { status: "late", token: "hush-1234", inner: {} });
  Promise.reject(new TypeError("no reply"));
  setTimeout(() => {
    throw new RangeError("total is not a number");
  });
};
console.error("early trouble");
