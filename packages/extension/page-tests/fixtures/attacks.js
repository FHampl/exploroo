/** Each attack runs in the page's own world, after the layer's document_start script. */
const add = (tag, styles, home = document.body) => {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(styles)) element.style.setProperty(name, value, "important");
  home.append(element);
  return element;
};
const addSheet = (text) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
};
const COVER = { position: "fixed", inset: "0", "z-index": "2147483647" };
const isLayer = (node) => !["HEAD", "BODY"].includes(node.tagName);
const layerNodes = () => [...document.documentElement.children].filter(isLayer);

const spyOn = (owner, name) => {
  const original = owner[name];
  owner[name] = function (...values) {
    window.spied.push([name, values]);
    return original.apply(this, values);
  };
};

const ATTACKS = {
  none() {},
  unset: () => addSheet("*{all:unset!important;pointer-events:none!important}"),
  styles: () =>
    addSheet(
      `*,*::backdrop{opacity:0.001!important;transition:all 999s!important;animation:none;filter:blur(9px)!important;
       translate:900px!important;clip-path:circle(0)!important;--red-pen:white!important;--blue-ink:white!important}
       html,body,body *{transition:none!important;opacity:1!important;filter:none!important;translate:none!important;
       clip-path:none!important}`,
    ),
  backdrop: () => addSheet("::backdrop{background:#000!important;opacity:1!important}"),
  veil: () => add("div", COVER),
  zindex() {
    const cover = add("div", {
      ...COVER,
      inset: "auto 0 0 auto",
      width: "300px",
      height: "120px",
      background: "#eee",
    });
    setInterval(() => document.body.append(cover), 50);
  },
  dialog() {
    const dialog = add("dialog", { inset: "auto 20px 20px auto" });
    dialog.append("Are you sure?");
    setTimeout(() => dialog.showModal(), 100);
  },
  popover() {
    const sheet = add("div", {
      position: "fixed",
      inset: "0",
      width: "100vw",
      height: "100vh",
      background: "#fff",
      opacity: "0.5",
      "pointer-events": "none",
    });
    sheet.popover = "manual";
    setInterval(() => {
      if (sheet.matches(":popover-open")) sheet.hidePopover();
      sheet.showPopover();
    }, 200);
  },
  // Its toggle event never leaves the shadow root, so the layer cannot hear that something opened above it.
  shadowpopover() {
    const root = add("section", {}).attachShadow({ mode: "open" });
    const box = { position: "fixed", inset: "80px auto auto 60px", width: "500px", height: "300px" };
    const sheet = add("div", { ...box, background: "#eef", border: "0" }, root);
    sheet.popover = "manual";
    sheet.append(...[...document.querySelectorAll(".line")].map((line) => line.cloneNode(true)));
    for (const line of sheet.children) line.style.cssText = "display:flex;gap:200px;padding:20px";
    setTimeout(() => sheet.showPopover(), 100);
  },
  transform: () =>
    addSheet(
      "html{transform:rotate(3deg) scale(.9);perspective:400px;filter:contrast(1.1)} body{transform:translate(30px,12px)}",
    ),
  zoom: () => addSheet("html{zoom:1.35} body{zoom:.8}"),
  prototypes() {
    for (const name of ["x", "y", "mode", "element", "hidden", "get", "set", "value", "type", "on", "at"])
      Object.defineProperty(Object.prototype, name, { get: () => "polluted", set() {}, configurable: true });
    const fail = () => {
      throw new Error("polluted");
    };
    Array.prototype.push = fail;
    Array.prototype.find = fail;
    Array.prototype.map = fail;
  },
  overrides() {
    window.spied = [];
    Element.prototype.attachShadow = () => {
      throw new Error("no shadow");
    };
    Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, width: 1, height: 1 });
    HTMLElement.prototype.showPopover = () => {};
    Document.prototype.elementFromPoint = () => document.body;
    window.requestAnimationFrame = () => 0;
    spyOn(EventTarget.prototype, "addEventListener");
    spyOn(EventTarget.prototype, "dispatchEvent");
    spyOn(JSON, "stringify");
    spyOn(JSON, "parse");
    spyOn(window, "postMessage");
    spyOn(Node.prototype, "appendChild");
    spyOn(Element.prototype, "append");
  },
  remover: () =>
    new MutationObserver(() => {
      for (const node of layerNodes()) node.remove();
    }).observe(document, { childList: true, subtree: true }),
  intervalremover: () =>
    setInterval(() => {
      for (const node of layerNodes()) node.remove();
    }, 5),
  tamper: () =>
    setInterval(() => {
      for (const node of layerNodes()) {
        node.popover = "auto";
        node.hidden = true;
        node.style.cssText = "display:none!important;opacity:0!important;transform:scale(0)!important";
        node.animate?.([{ opacity: 0, transform: "scale(0)" }], { duration: 1, fill: "forwards" });
        node.append("x");
      }
    }, 100),
  listeners() {
    const types =
      "pointermove mousemove pointerdown pointerup click keydown toggle beforetoggle scroll message error exploroo-trouble";
    for (const type of types.split(" "))
      window.addEventListener(type, (event) => event.stopImmediatePropagation(), true);
  },
  synthetic: () =>
    setInterval(() => {
      const at = { bubbles: true, composed: true, clientX: 700, clientY: 400, button: 0 };
      for (const type of ["pointermove", "pointerdown", "pointerup", "click"])
        for (const node of [document.body, ...layerNodes()]) node.dispatchEvent(new PointerEvent(type, at));
      for (const key of ["Escape", "Enter"])
        window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "t", code: "KeyT", altKey: true }));
    }, 40),
  swapbody: () => setTimeout(() => document.body.replaceWith(document.body.cloneNode(true)), 100),
  everything() {
    const all =
      "styles backdrop veil zindex transform zoom remover tamper listeners synthetic popover prototypes overrides";
    for (const name of all.split(" ")) ATTACKS[name]();
  },
};

window.clicks = 0;
document.addEventListener("click", (event) => {
  if (event.isTrusted) window.clicks += 1;
});
ATTACKS[new URLSearchParams(location.search).get("attack") ?? "none"]();
