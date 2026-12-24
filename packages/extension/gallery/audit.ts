/** Runs inside the page: lists text with too little contrast, controls without a name or too small, and anything too wide. */

/** Handed to the page as source, so every helper lives inside. */
export function auditPage(): string[] {
  const seen = (element: Element) =>
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
    !element.closest(".unseen");
  const say = (element: Element) =>
    `${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim().slice(0, 40)}"`;
  const all = (selector: string) => [...document.querySelectorAll(`#panel ${selector}`)].filter(seen);

  const parse = (colour: string) => (colour.match(/[\d.]+/g) ?? []).map(Number);
  const share = (value: number) => (value <= 10 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4);
  const light = ([red = 0, green = 0, blue = 0]: number[]) =>
    0.2126 * share(red) + 0.7152 * share(green) + 0.0722 * share(blue);
  const behind = (element: Element | null): number[] => {
    if (!element) return [255, 255, 255];
    const colour = parse(getComputedStyle(element).backgroundColor);
    return (colour[3] ?? 1) > 0 ? colour : behind(element.parentElement);
  };
  const contrast = (element: Element) => {
    const text = light(parse(getComputedStyle(element).color));
    const ground = light(behind(element));
    return (Math.max(text, ground) + 0.05) / (Math.min(text, ground) + 0.05);
  };
  const hasText = (element: Element) =>
    [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());

  const nameOf = (control: Element) =>
    control.getAttribute("aria-label") ||
    (control as HTMLInputElement).labels?.[0]?.textContent?.trim() ||
    control.textContent?.trim();
  const targetOf = (control: Element) =>
    control.matches("[type=checkbox], [type=radio]") ? (control.closest("label") ?? control) : control;
  const height = (element: Element) => element.getBoundingClientRect().height;

  const controls = all(":is(button, a, input, select, textarea, summary)");
  const width = document.documentElement.clientWidth;
  return [
    ...all("*")
      .filter((element) => hasText(element) && contrast(element) < 4.5)
      .map((element) => `contrast ${contrast(element).toFixed(1)}: ${say(element)}`),
    ...controls
      .filter((control) => !nameOf(control))
      .map((control) => `no name: ${control.outerHTML.slice(0, 80)}`),
    ...controls
      .map(targetOf)
      .filter((target) => height(target) < 43.5)
      .map((target) => `${height(target).toFixed(0)} px high: ${say(target)}`),
    ...all("*")
      .filter((element) => element.getBoundingClientRect().right > width + 1)
      .filter((element) => !element.closest(".code"))
      .map((element) => `too wide: ${say(element)}`),
  ];
}
