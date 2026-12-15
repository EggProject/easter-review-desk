export interface CartVariantSpec {
  readonly id: "a" | "b" | "c"
  readonly label: string
  readonly description: string
  readonly recommended: boolean
  readonly layout: "summary-right" | "summary-below" | "summary-sticky"
}

export const CART_VARIANTS: readonly [
  CartVariantSpec,
  CartVariantSpec,
  CartVariantSpec,
] = [
  {
    id: "a",
    label: "Összesítő jobb oldalt",
    description:
      "Széles nézetben az összesítő külön oszlopba kerül a termékek jobb oldalán.",
    recommended: true,
    layout: "summary-right",
  },
  {
    id: "b",
    label: "Összesítő a sorok alatt",
    description: "Az összesítő a terméklista alatt jelenik meg.",
    recommended: false,
    layout: "summary-below",
  },
  {
    id: "c",
    label: "Összesítő rögzített sávban",
    description:
      "Az összesítő görgetés közben is látható a képernyő alján.",
    recommended: false,
    layout: "summary-sticky",
  },
]

const cartCss = `* { box-sizing: border-box; }
body {
  margin: 0;
  background: #f3f4f6;
  color: #222222;
  font: 1rem/1.5 system-ui, sans-serif;
}
header {
  padding: 0.75rem clamp(1rem, 4vw, 2rem);
  background: #0d9488;
  color: #ffffff;
  font-size: 1.375rem;
  font-weight: 700;
}
main {
  max-width: 76rem;
  margin-inline: auto;
  padding: 1rem clamp(1rem, 4vw, 2rem) 2rem;
}
h1 { margin: 0 0 1rem; }
.cart, .cart-items { display: grid; gap: 0.75rem; }
.cart-items { margin: 0; padding: 0; list-style: none; }
.cart-row, .summary {
  background: #ffffff;
  border-radius: 0.75rem;
  padding: 1rem;
}
.cart-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) max-content max-content;
  align-items: center;
  gap: 0.5rem 1rem;
}
.product { display: grid; }
.product span { color: #555555; }
.quantity { display: flex; align-items: center; gap: 0.25rem; }
button {
  border: 0;
  border-radius: 0.5rem;
  background: #e6eee8;
  color: inherit;
  cursor: pointer;
  font: inherit;
  min-width: 2rem;
  min-height: 2rem;
}
.summary { display: grid; gap: 0.75rem; }
.summary p {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0;
}
.summary button {
  padding: 0.5rem 0.75rem;
  background: #65a30d;
  font-weight: 700;
}
.summary-sticky main { padding-bottom: 10rem; }
.summary-sticky .summary {
  position: fixed;
  inset: auto 0 0;
  border-top: 1px solid #d1d5db;
  border-radius: 0;
  padding-inline: clamp(1rem, 4vw, 2rem);
}
@media (min-width: 600px) {
  .summary-right .cart {
    grid-template-columns: minmax(0, 1fr) minmax(13rem, 34%);
    align-items: start;
  }
  .summary-sticky .summary {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }
}
@media (max-width: 767px) {
  .cart-row { grid-template-columns: minmax(0, 1fr) max-content; }
  .product { grid-column: 1 / -1; }
}
`

const cartJs = `const rows = document.querySelectorAll("[data-price]")
const total = document.querySelector("[data-total]")

function formatPrice(amount) {
  return String(amount).replace(/\\B(?=(\\d{3})+(?!\\d))/g, " ") + " Ft"
}

function updateTotals() {
  let sum = 0
  for (const row of document.querySelectorAll("[data-price]")) {
    const qtyEl = row.querySelector("[data-quantity]")
    const rowTotalEl = row.querySelector("[data-row-total]")
    if (!qtyEl || !rowTotalEl) continue
    const quantity = Number(qtyEl.textContent)
    const rowTotal = Number(row.getAttribute("data-price")) * quantity
    rowTotalEl.textContent = formatPrice(rowTotal)
    sum += rowTotal
  }
  if (total) total.textContent = formatPrice(sum)
}

for (const row of rows) {
  const quantity = row.querySelector("[data-quantity]")
  for (const button of row.querySelectorAll("[data-step]")) {
    button.addEventListener("click", () => {
      if (!quantity) return
      const next = Number(quantity.textContent) + Number(button.getAttribute("data-step"))
      if (next <= 0) {
        row.remove()
      } else {
        quantity.textContent = String(next)
      }
      updateTotals()
    })
  }
}
`

function cartHtml(layout: CartVariantSpec["layout"]): string {
  return `<!doctype html>
<html lang="hu">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Kosár | Zöldpolc</title>
  <link rel="stylesheet" href="style.css">
</head>
<body class="${layout}">
  <header>Zöldpolc</header>
  <main>
    <h1>Kosár</h1>
    <div class="cart">
      <ul class="cart-items" aria-label="A kosár tartalma">
        <li id="row-mug" class="cart-row" data-price="3490">
          <div class="product">
            <strong>Kerámia bögre</strong>
            <span>3 490 Ft / db</span>
          </div>
          <div class="quantity">
            <button type="button" data-step="-1" aria-label="Mennyiség csökkentése: Kerámia bögre">−</button>
            <span data-quantity>1</span> db
            <button type="button" data-step="1" aria-label="Mennyiség növelése: Kerámia bögre">+</button>
          </div>
          <strong data-row-total>3 490 Ft</strong>
        </li>
        <li id="row-apron" class="cart-row" data-price="8990">
          <div class="product">
            <strong>Lenvászon kötény</strong>
            <span>8 990 Ft / db</span>
          </div>
          <div class="quantity">
            <button type="button" data-step="-1" aria-label="Mennyiség csökkentése: Lenvászon kötény">−</button>
            <span data-quantity>1</span> db
            <button type="button" data-step="1" aria-label="Mennyiség növelése: Lenvászon kötény">+</button>
          </div>
          <strong data-row-total>8 990 Ft</strong>
        </li>
        <li id="row-board" class="cart-row" data-price="5490">
          <div class="product">
            <strong>Bambusz vágódeszka</strong>
            <span>5 490 Ft / db</span>
          </div>
          <div class="quantity">
            <button type="button" data-step="-1" aria-label="Mennyiség csökkentése: Bambusz vágódeszka">−</button>
            <span data-quantity>1</span> db
            <button type="button" data-step="1" aria-label="Mennyiség növelése: Bambusz vágódeszka">+</button>
          </div>
          <strong data-row-total>5 490 Ft</strong>
        </li>
      </ul>
      <section id="summary" class="summary" aria-label="Kosárösszesítő">
        <p>Összesen <strong data-total aria-live="polite">17 970 Ft</strong></p>
        <button id="checkout" type="button">Tovább a pénztárhoz</button>
      </section>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>
`
}

const encoder = new TextEncoder()

export function variantBundleFiles(
  variant: CartVariantSpec
): ReadonlyArray<{ path: string; content: Buffer }> {
  return [
    { path: `${variant.id}/index.html`, content: Buffer.from(encoder.encode(cartHtml(variant.layout))) },
    { path: `${variant.id}/style.css`, content: Buffer.from(encoder.encode(cartCss)) },
    { path: `${variant.id}/app.js`, content: Buffer.from(encoder.encode(cartJs)) },
  ]
}
