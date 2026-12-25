/** The behaviour of the order desk, with its planted faults. The list of them is in src/demo-app/faults.ts. */
const at = (id) => document.getElementById(id);
const on = (id, type, run) => at(id)?.addEventListener(type, run);
const page = location.pathname.split("/").pop() || "orders.html";
for (const link of document.querySelectorAll("header a"))
  if (link.getAttribute("href") === page) link.setAttribute("aria-current", "page");
const billing = `${location.protocol}//${document.documentElement.dataset.billing || location.host}`;

// Fault "wrong-total": the delivery fee is added a second time when a quote is chosen.
on("quote", "change", ({ target }) => {
  at("quote-line").hidden = !target.value;
  at("total").textContent = target.value ? "1,284.00" : "1,254.00";
});
// Fault "slots-fail": the request fails and the page says nothing.
on("slots", "click", async () => {
  const answer = await fetch("api/delivery-slots?customer=4711&token=hush");
  if (answer.ok) at("slots-found").textContent = "3 slots";
});
// Fault "reset-loud": the loud button throws the settings away without a question.
on("reset", "click", () => {
  for (const id of ["company", "token", "fee"]) at(id).value = "";
  at("done").textContent = "All settings were reset.";
});
on("keep", "click", () => (at("done").textContent = "Saved."));
on("refresh", "click", () => location.reload());
on("login", "submit", (event) => {
  event.preventDefault();
  at("who").textContent = "Signed in.";
});
if (at("pay")) at("pay").src = `${billing}/pay.html`;
if (at("billing")) at("billing").href = `${billing}/billing.html`;

const WEEKS = { "Week 1": 41, "Week 2": 56, "Week 3": 38, "Week 4": 62 };
function draw(weeks) {
  const bars = Object.values(weeks).map((orders) => {
    const bar = document.createElement("div");
    bar.style.height = `${orders * 3}px`;
    bar.title = `${orders} orders`;
    return bar;
  });
  at("chart").replaceChildren(...bars);
  const names = Object.keys(weeks).map((name) => {
    const text = document.createElement("span");
    text.textContent = name;
    return text;
  });
  at("names").replaceChildren(...names);
}
// Fault "slow-report": the answer takes its time, and only a pale word says so.
if (at("chart"))
  fetch("api/report").then(() => {
    draw(WEEKS);
    at("loading").hidden = true;
    at("ready").hidden = false;
  });
// Fault "chart-stuck": last month has no weeks, which ends in the console. The chart stays as it was.
on("period", "change", ({ target }) => {
  try {
    draw(target.value === "This month" ? WEEKS : undefined);
  } catch (error) {
    console.error(`Report: cannot draw "${target.value}": ${error.message}`);
  }
});
