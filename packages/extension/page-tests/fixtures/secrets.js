/** Fills a page with the fresh secrets a test has made, in every place where apps tend to show them. */
const secrets = window.secrets ?? {};
const form = document.querySelector("#f");

function addField(name, label, attributes, value) {
  const holder = document.createElement("label");
  const field = document.createElement(name === "area" ? "textarea" : "input");
  for (const [key, text] of Object.entries(attributes)) field.setAttribute(key, text);
  if (name === "area") field.textContent = value;
  else field.setAttribute("value", value);
  field.dataset.t = name;
  holder.append(`${label} `, field);
  form.append(holder);
  return field;
}

function addText(name, html) {
  const line = document.createElement("p");
  line.dataset.t = name;
  line.innerHTML = html;
  form.append(line);
}

addField("pw", "Password", { type: "password" }, secrets.password);
const shown = addField("shown", "Login", { type: "password", name: "x1" }, secrets.shown);
window.showPassword = () => {
  shown.type = "text";
};
addField("card", "Card number", { autocomplete: "cc-number" }, secrets.card);
addField("cvc", "Code on the back", { name: "cvc" }, secrets.cvc);
addField("otp", "Verification", { autocomplete: "one-time-code" }, secrets.otp);
addField("key", "Key", { name: "apiKey" }, secrets.apiKey);
addField("plain", "Nickname", { name: "nick" }, secrets.plain);
addField("area", "Notes", { name: "notes" }, secrets.area);
addText("edit", `<span contenteditable="true">${secrets.edit}</span>`);
addText("jwt", `Session ${secrets.jwt} expires soon`);
addText("live", `Use ${secrets.live} on the server`);
addText("cardtext", `Paid with ${secrets.cardText}`);
addText("labelled", `API key: ${secrets.labelled}`);
addText("split", `<span>Recovery code</span> <b data-t="splitvalue">${secrets.split}</b>`);
addText(
  "attr",
  `<button aria-label="Copy ${secrets.attr}" id="k-${secrets.idToken}" type="button">Copy</button>`,
);
addText("link", `<a href="/x?token=${secrets.query}">Reset link</a>`);
addText("own", `Customer ${secrets.own}`);

class SecretBox extends HTMLElement {
  connectedCallback() {
    this.attachShadow({
      mode: "closed",
    }).innerHTML = `<label>PIN <input type="password" value="${secrets.closed}"></label><p>Bearer ${secrets.bearer}</p>`;
  }
}
customElements.define("s-box", SecretBox);
form.append(document.createElement("s-box"));
