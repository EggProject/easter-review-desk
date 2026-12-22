import type { HtmlBundle } from "./types"

type CartLayout = "old" | "summary-right" | "summary-below" | "summary-sticky"

const products = [
  { id: "mug", name: "Kerámia bögre", price: 3490 },
  { id: "apron", name: "Lenvászon kötény", price: 8990 },
  { id: "board", name: "Bambusz vágódeszka", price: 5490 },
]
const thousands = /\B(?=(\d{3})+(?!\d))/g

function priceText(amount: number) {
  return String(amount).replace(thousands, " ") + " Ft"
}

function cartRow(
  { id, name, price }: (typeof products)[number],
  layout: CartLayout
) {
  const minus =
    layout === "old"
      ? ""
      : `<button type="button" data-step="-1" aria-label="Mennyiség csökkentése: ${name}">−</button>`
  const plus =
    layout === "old"
      ? ""
      : `<button type="button" data-step="1" aria-label="Mennyiség növelése: ${name}">+</button>`
  return `<li id="row-${id}" class="cart-row" data-price="${price}">
    <div class="product">
      <strong>${name}</strong>
      <span>${priceText(price)} / db</span>
    </div>
    <div class="quantity">
      ${minus}
      <span data-quantity>1</span> db
      ${plus}
    </div>
    <strong data-row-total>${priceText(price)}</strong>
  </li>`
}

function cartPage(layout: CartLayout) {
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
        ${products.map((product) => cartRow(product, layout)).join("\n")}
      </ul>
      <section id="summary" class="summary" aria-label="Kosárösszesítő">
        <p>Összesen <strong data-total aria-live="polite">${priceText(products.reduce((total, product) => total + product.price, 0))}</strong></p>
        <button id="checkout" type="button">Tovább a pénztárhoz</button>
      </section>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>`
}

const stylesheet = `* { box-sizing: border-box; }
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
.old .cart-row, .old .summary, .old button { border-radius: 0; }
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
@media (prefers-color-scheme: dark) {
  :root { color-scheme: dark; }
  body { background: #101918; color: #f0f7f5; }
  header { background: #115e59; }
  .cart-row, .summary { background: #1d2c2a; }
  .product span { color: #b6ccc6; }
  button { background: #344c48; }
  button:focus-visible { outline: 2px solid #5eead4; outline-offset: 3px; }
  .summary button { background: #a3e635; color: #142308; }
  .summary-sticky .summary { border-color: #53746d; }
}
`

const script = `const rows = document.querySelectorAll("[data-price]")
const total = document.querySelector("[data-total]")

function formatPrice(amount) {
  return String(amount).replace(${thousands}, " ") + " Ft"
}

function updateTotals() {
  let sum = 0
  for (const row of document.querySelectorAll("[data-price]")) {
    const quantity = Number(row.querySelector("[data-quantity]").textContent)
    const rowTotal = Number(row.dataset.price) * quantity
    row.querySelector("[data-row-total]").textContent = formatPrice(rowTotal)
    sum += rowTotal
  }
  total.textContent = formatPrice(sum)
}

for (const row of rows) {
  const quantity = row.querySelector("[data-quantity]")
  for (const button of row.querySelectorAll("[data-step]")) {
    button.addEventListener("click", () => {
      const next = Number(quantity.textContent) + Number(button.dataset.step)
      if (next === 0) {
        row.remove()
      } else {
        quantity.textContent = String(next)
      }
      updateTotals()
    })
  }
}
`

export function sampleBundle(args: {
  id: string
  flavor: HtmlBundle["flavor"]
  layout: CartLayout
}): HtmlBundle {
  return {
    id: args.id,
    flavor: args.flavor,
    entry: "index.html",
    files: {
      "index.html": cartPage(args.layout),
      "style.css": stylesheet,
      "app.js": script,
    },
    widths: [390, 768, 1280],
  }
}
