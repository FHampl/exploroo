/** A link out of the panel. It opens through the browser, and it always shows where it goes. */
import { safeLink } from "../safe.js";
import { WORDS } from "../words.js";
import { useStore } from "./context.js";

export function OutsideLink({ address, title }: { address: string; title: string }) {
  const { host } = useStore();
  const link = safeLink(address);
  if (!link) return <span class="fact">{address}</span>;
  const open = (event: MouseEvent) => {
    event.preventDefault();
    host.openLink(link.href);
  };
  return (
    <>
      <a href={link.href} rel="noreferrer" aria-label={WORDS.logged.opens(title, link.where)} onClick={open}>
        {WORDS.logged.open}
      </a>{" "}
      <span class="fact">{link.where}</span>
    </>
  );
}
