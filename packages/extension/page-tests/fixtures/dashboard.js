/** Fills the dashboard. `?rows=500` makes it a page of about 7,600 elements. */
const addCell = (row, text, name, tag = "td") => {
  const cell = document.createElement(tag);
  cell.textContent = text;
  if (name) cell.dataset.t = name;
  row.append(cell);
  return cell;
};
const NAMES = "Ada Berg,Bo Cruz,Cy Dahl,Di Egan,Ed Falk,Fay Gray,Gus Holm,Ida Jung,Jon Kerr,Kim Lund".split(
  ",",
);
const DEPOTS = ["Brno", "Graz", "Lyon", "Oslo", "Porto", "Turin"];
const MONTHS = "Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec".split(",");
const ICONS = { edit: "M3 13l1-3 7-7 2 2-7 7z", delete: "M3 4h10M6 4V2.5h4V4M4.5 4l.5 9.5h6l.5-9.5" };

const iconButton = (name, index) =>
  `<button class="act" data-t="${name}-${index}"><svg viewBox="0 0 16 16"><path d="${ICONS[name]}"/></svg></button>`;

const drivers = document.querySelector("#drivers tbody");
const count = Number(new URLSearchParams(location.search).get("rows") ?? 40);
for (let index = 0; index < count; index++) {
  const row = drivers.insertRow();
  addCell(row, `${NAMES[index % 10]}${index > 9 ? ` ${1 + Math.floor(index / 10)}` : ""}`);
  addCell(row, DEPOTS[index % 6]);
  addCell(row, 20 + ((index * 7) % 23), `stops-${index}`);
  addCell(row, `${index === 3 ? 140 : 80 + ((index * 3) % 20)}%`, `ontime-${index}`);
  addCell(row, 110 + ((index * 13) % 90), `km-${index}`);
  addCell(row, "").innerHTML = `<span class="pill" data-t="status-${index}">Active</span>`;
  addCell(row, "").innerHTML = `${iconButton("edit", index)} ${iconButton("delete", index)}`;
}
for (const month of MONTHS) addCell(document.querySelector("#depots thead tr"), month, `head-${month}`, "th");
for (const [at, depot] of DEPOTS.entries()) {
  const row = document.querySelector("#depots tbody").insertRow();
  addCell(row, depot);
  for (const [month, name] of MONTHS.entries())
    addCell(
      row,
      at === 2 && month === 4 ? "NaN" : 300 + ((900 + at * 137 + month * 61) % 1400),
      `${depot}-${name}`,
    );
}

const chart = document.querySelector("#chart");
const { clientWidth: width, clientHeight: height } = chart;
chart.width = width * devicePixelRatio;
chart.height = height * devicePixelRatio;
const pen = chart.getContext("2d");
pen.scale(devicePixelRatio, devicePixelRatio);
for (const [index, value] of [62, 71, 55, 98, 20, 66].entries()) {
  pen.fillStyle = index === 3 ? "#d9803c" : "#5a76d8";
  pen.fillRect(
    20 + (index * (width - 30)) / 6,
    height - 24 - value * 1.9,
    (width - 30) / 6 - 22,
    value * 1.9,
  );
}
