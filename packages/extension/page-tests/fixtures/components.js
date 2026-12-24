/** Custom elements with open and closed roots, and frames of an allowed and of a foreign origin. */
document.querySelector("#cross").src = `http://127.0.0.1:${location.port}/pay.html`;
document.querySelector("#blocked").src = `http://blocked.localhost:${location.port}/relay.html`;

const STYLE = `<style>:host{display:block}.box{background:#fff;border:1px solid #cdd6dc;border-radius:8px;padding:14px}
.row{display:flex;justify-content:space-between;align-items:center;gap:10px}
button{font:inherit;padding:6px 12px;border:1px solid #9fb0ba;border-radius:6px;background:#fff}b{font-size:17px}</style>`;

window.closedRoots = {};

class PriceTag extends HTMLElement {
  connectedCallback() {
    const city = this.getAttribute("city").toLowerCase();
    const root = this.attachShadow({ mode: "closed" });
    window.closedRoots[city] = root;
    root.innerHTML = `${STYLE}<div class="row"><b data-t="price-${city}">${this.getAttribute("price")} EUR</b>
      <button data-t="recalc-${city}">Recalculate</button></div>`;
  }
}

class TripCard extends HTMLElement {
  connectedCallback() {
    const city = this.getAttribute("city");
    const name = city.toLowerCase();
    this.attachShadow({ mode: "open" }).innerHTML = `${STYLE}<div class="box">
      <div class="row"><b role="heading" aria-level="2" data-t="city-${name}">${city}</b>
      <span data-t="nights-${name}">${this.getAttribute("nights")} nights</span></div>
      <price-tag city="${city}" price="${this.getAttribute("price")}"></price-tag>
      <div class="row"><label><input type="checkbox" data-t="breakfast-${name}"> Breakfast</label>
      <button data-t="book-${name}">Book</button></div></div>`;
  }
}
customElements.define("price-tag", PriceTag);
customElements.define("trip-card", TripCard);
