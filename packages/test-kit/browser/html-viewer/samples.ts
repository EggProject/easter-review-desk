import { crc32 } from "node:zlib"

export interface BundleFile {
  readonly path: string
  readonly content: Uint8Array
}

export interface SampleBundleSpec {
  readonly reviewId: string
  readonly title: string
  readonly question: string
  readonly flavor: "mockup" | "prototype"
  readonly widths: readonly number[]
  readonly panes: readonly {
    readonly id: "a" | "b"
    readonly label: string
    readonly folder: string
    readonly entry: string
    readonly files: readonly BundleFile[]
  }[]
}

const encoder = new TextEncoder()

function utf8(text: string): Uint8Array {
  return encoder.encode(text)
}

export function buildStoredZip(files: readonly BundleFile[]): Uint8Array {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const file of files) {
    const name = Buffer.from(file.path, "utf8")
    const data = Buffer.from(file.content)
    const checksum = crc32(data) >>> 0

    const local = Buffer.alloc(30 + name.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x800, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt16LE(33, 12)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    name.copy(local, 30)

    const central = Buffer.alloc(46 + name.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(0x0314, 4)
    local.copy(central, 6, 4, 30)
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38)
    central.writeUInt32LE(offset, 42)
    name.copy(central, 46)

    locals.push(local, data)
    centrals.push(central)
    offset += local.length + data.length
  }

  const directorySize = centrals.reduce((sum, part) => sum + part.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(centrals.length, 8)
  end.writeUInt16LE(centrals.length, 10)
  end.writeUInt32LE(directorySize, 12)
  end.writeUInt32LE(offset, 16)

  return Buffer.concat([...locals, ...centrals, end])
}

export function readStoredZip(archive: Uint8Array): Map<string, Uint8Array> {
  const buffer = Buffer.from(archive)
  const entries = new Map<string, Uint8Array>()
  let offset = 0
  while (offset + 30 <= buffer.length) {
    const signature = buffer.readUInt32LE(offset)
    if (signature !== 0x04034b50) break
    const packedSize = buffer.readUInt32LE(offset + 18)
    const nameLength = buffer.readUInt16LE(offset + 26)
    const extraLength = buffer.readUInt16LE(offset + 28)
    const nameStart = offset + 30
    const dataStart = nameStart + nameLength + extraLength
    const name = buffer.subarray(nameStart, nameStart + nameLength).toString("utf8")
    entries.set(name, new Uint8Array(buffer.subarray(dataStart, dataStart + packedSize)))
    offset = dataStart + packedSize
  }
  return entries
}

const ordersCss = `* { box-sizing: border-box; }
body {
  margin: 0;
  background: #f3f4f6;
  color: #1f2937;
  font: 1rem/1.5 system-ui, sans-serif;
}
header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem 1.25rem;
  background: #0f766e;
  color: #ffffff;
  font-weight: 700;
}
main {
  max-width: 72rem;
  margin-inline: auto;
  padding: 1rem 1.25rem 2rem;
}
h1 { margin: 0 0 1rem; font-size: 1.5rem; }
.orders-layout {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1rem;
  align-items: start;
}
.orders-list {
  display: grid;
  gap: 0.5rem;
  list-style: none;
  margin: 0;
  padding: 0;
}
.order-btn {
  width: 100%;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  padding: 0.875rem 1rem;
  border: 1px solid #d1d5db;
  border-radius: 0.75rem;
  background: #ffffff;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.order-btn[aria-expanded="true"] {
  border-color: #0f766e;
  background: #f0fdfa;
}
.order-details {
  padding: 1rem;
  border: 1px solid #d1d5db;
  border-radius: 0.75rem;
  background: #ffffff;
}
.order-details[hidden] {
  display: none;
}
.badge {
  display: inline-block;
  padding: 0.125rem 0.5rem;
  border-radius: 999px;
  background: #ccfbf1;
  color: #115e59;
  font-size: 0.875rem;
  font-weight: 600;
}
@media (min-width: 768px) {
  .orders-layout {
    grid-template-columns: 1fr 1fr;
  }
}
@media (min-width: 1200px) {
  .orders-layout {
    grid-template-columns: 1.4fr 1fr;
  }
}
`

const ordersHtml = `<!doctype html>
<html lang="hu">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Rendelések | Zöldpolc</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <span>Zöldpolc Admin</span>
    <span data-viewport-width></span>
  </header>
  <main>
    <h1>Rendelések</h1>
    <div class="orders-layout" data-layout-grid>
      <ul class="orders-list" aria-label="Rendelések listája">
        <li>
          <button type="button" class="order-btn" data-order-id="1041" aria-expanded="false">
            <span><strong>#1041</strong> · Kerámia műhely</span>
            <span>8 990 Ft</span>
          </button>
        </li>
        <li>
          <button type="button" class="order-btn" data-order-id="1042" aria-expanded="false">
            <span><strong>#1042</strong> · Zöldpolc raktár</span>
            <span>15 970 Ft</span>
          </button>
        </li>
        <li>
          <button type="button" class="order-btn" data-order-id="1043" aria-expanded="false">
            <span><strong>#1043</strong> · Vászon stúdió</span>
            <span>12 450 Ft</span>
          </button>
        </li>
      </ul>
      <section id="order-details" class="order-details" aria-label="Rendelés részletei" hidden>
        <h2 data-detail-title>Rendelés részletei</h2>
        <p><span class="badge" data-detail-status></span></p>
        <p data-detail-items></p>
        <p data-detail-address></p>
      </section>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>
`

const ordersJs = `const orders = {
  "1041": {
    title: "Rendelés #1041 részletei",
    status: "Kiszállítva",
    items: "1x Lenvászon kötény (8 990 Ft)",
    address: "Átvételi pont: 1052 Budapest, Deák tér 4.",
  },
  "1042": {
    title: "Rendelés #1042 részletei",
    status: "Feldolgozás alatt",
    items: "2x Kerámia bögre, 1x Lenvászon kötény (15 970 Ft)",
    address: "Csomagpont: 6720 Szeged, Fő utca 12.",
  },
  "1043": {
    title: "Rendelés #1043 részletei",
    status: "Fizetésre vár",
    items: "2x Bambusz vágódeszka, 1x Poháralátét (12 450 Ft)",
    address: "Házhozszállítás: 4024 Debrecen, Piac utca 8.",
  },
}

const details = document.getElementById("order-details")
const titleEl = document.querySelector("[data-detail-title]")
const statusEl = document.querySelector("[data-detail-status]")
const itemsEl = document.querySelector("[data-detail-items]")
const addressEl = document.querySelector("[data-detail-address]")
const widthEl = document.querySelector("[data-viewport-width]")

function syncWidth() {
  if (widthEl) widthEl.textContent = String(window.innerWidth) + " px"
}
syncWidth()
window.addEventListener("resize", syncWidth)

for (const button of document.querySelectorAll("[data-order-id]")) {
  button.addEventListener("click", () => {
    const id = button.getAttribute("data-order-id")
    const entry = id ? orders[id] : undefined
    if (!entry || !details) return
    for (const candidate of document.querySelectorAll("[data-order-id]")) {
      candidate.setAttribute("aria-expanded", candidate === button ? "true" : "false")
    }
    if (titleEl) titleEl.textContent = entry.title
    if (statusEl) statusEl.textContent = entry.status
    if (itemsEl) itemsEl.textContent = entry.items
    if (addressEl) addressEl.textContent = entry.address
    details.hidden = false
    document.body.dataset.openOrder = id ?? ""
  })
}
`

function cartCss(oldLook: boolean): string {
  return `* { box-sizing: border-box; }
body {
  margin: 0;
  background: #f3f4f6;
  color: #222222;
  font: 1rem/1.5 system-ui, sans-serif;
}
header {
  padding: 0.75rem 1.25rem;
  background: ${oldLook ? "#475569" : "#0d9488"};
  color: #ffffff;
  font-size: 1.25rem;
  font-weight: 700;
}
main {
  max-width: 76rem;
  margin-inline: auto;
  padding: 1rem 1.25rem 2rem;
}
h1 { margin: 0 0 1rem; }
.cart, .cart-items { display: grid; gap: 0.75rem; }
.cart-items { margin: 0; padding: 0; list-style: none; }
.cart-row, .summary {
  background: #ffffff;
  border-radius: ${oldLook ? "0" : "0.75rem"};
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
  border-radius: ${oldLook ? "0" : "0.5rem"};
  background: #e6eee8;
  color: inherit;
  cursor: pointer;
  font: inherit;
  min-width: 2rem;
  min-height: 2rem;
  padding: 0.25rem 0.625rem;
}
.summary { display: grid; gap: 0.75rem; }
.summary p {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  margin: 0;
}
.details-box {
  padding: 0.75rem;
  border: 1px solid #d1d5db;
  border-radius: ${oldLook ? "0" : "0.5rem"};
  background: #f8fafc;
  font-size: 0.9375rem;
}
.details-box[hidden] { display: none; }
@media (min-width: 768px) {
  .cart {
    grid-template-columns: minmax(0, 1fr) minmax(14rem, 34%);
    align-items: start;
  }
}
@media (max-width: 767px) {
  .cart-row { grid-template-columns: 1fr; }
}
`
}

function cartHtml(variant: "single" | "old" | "new"): string {
  const heading =
    variant === "old"
      ? "Kosár (régi nézet)"
      : variant === "new"
        ? "Kosár (új nézet)"
        : "Kosár"
  const deliveryNote =
    variant === "old"
      ? "Régi szállítási összegző: 1 490 Ft, átvétel 3 munkanap."
      : "Új szállítási összegző: 990 Ft, átvétel 1 munkanap."

  return `<!doctype html>
<html lang="hu">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${heading} | Zöldpolc</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>Zöldpolc</header>
  <main>
    <h1>${heading}</h1>
    <div class="cart">
      <ul class="cart-items" aria-label="A kosár tartalma">
        <li id="row-mug" class="cart-row" data-price="3490">
          <div class="product">
            <strong>Kerámia bögre</strong>
            <span>3 490 Ft / db</span>
          </div>
          <div class="quantity">
            <button type="button" data-step="-1" aria-label="Mennyiség csökkentése: Kerámia bögre">-</button>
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
            <button type="button" data-step="-1" aria-label="Mennyiség csökkentése: Lenvászon kötény">-</button>
            <span data-quantity>1</span> db
            <button type="button" data-step="1" aria-label="Mennyiség növelése: Lenvászon kötény">+</button>
          </div>
          <strong data-row-total>8 990 Ft</strong>
        </li>
      </ul>
      <section id="summary" class="summary" aria-label="Kosárösszesítő">
        <p>Összesen <strong data-total aria-live="polite">12 480 Ft</strong></p>
        <button type="button" data-toggle-details aria-expanded="false">Rendelés részletei</button>
        <div class="details-box" data-details hidden>${deliveryNote}</div>
      </section>
    </div>
  </main>
  <script src="app.js"></script>
</body>
</html>
`
}

const cartJs = `const total = document.querySelector("[data-total]")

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

for (const row of document.querySelectorAll("[data-price]")) {
  const quantity = row.querySelector("[data-quantity]")
  for (const button of row.querySelectorAll("[data-step]")) {
    button.addEventListener("click", () => {
      if (!quantity) return
      const next = Math.max(1, Number(quantity.textContent) + Number(button.getAttribute("data-step")))
      quantity.textContent = String(next)
      updateTotals()
    })
  }
}

const detailsToggle = document.querySelector("[data-toggle-details]")
const detailsBox = document.querySelector("[data-details]")
if (detailsToggle && detailsBox) {
  detailsToggle.addEventListener("click", () => {
    const open = detailsBox.hasAttribute("hidden")
    if (open) {
      detailsBox.removeAttribute("hidden")
      detailsToggle.setAttribute("aria-expanded", "true")
    } else {
      detailsBox.setAttribute("hidden", "")
      detailsToggle.setAttribute("aria-expanded", "false")
    }
  })
}
`

export const SAMPLE_SPECS: readonly SampleBundleSpec[] = [
  {
    reviewId: "r-orders-mockup",
    title: "Rendelések admin oldal",
    question: "Átlátható a rendeléslista és a megnyitott rendelés részletei mobilon és széles képernyőn?",
    flavor: "mockup",
    widths: [390, 768, 1280],
    panes: [
      {
        id: "a",
        label: "Rendelések",
        folder: ".",
        entry: "index.html",
        files: [
          { path: "index.html", content: utf8(ordersHtml) },
          { path: "style.css", content: utf8(ordersCss) },
          { path: "app.js", content: utf8(ordersJs) },
        ],
      },
    ],
  },
  {
    reviewId: "r-cart-html",
    title: "Kosár képernyő interaktív prototípus",
    question: "Működik a mennyiségváltás és az összesítő frissítése?",
    flavor: "prototype",
    widths: [390, 768, 1280],
    panes: [
      {
        id: "a",
        label: "Új kosár oldal",
        folder: ".",
        entry: "index.html",
        files: [
          { path: "index.html", content: utf8(cartHtml("single")) },
          { path: "style.css", content: utf8(cartCss(false)) },
          { path: "app.js", content: utf8(cartJs) },
        ],
      },
    ],
  },
  {
    reviewId: "r-cart-old-new-html",
    title: "Kosár: régi és új állapot",
    question: "Jobb az új lekerekített elrendezés a régi szögletes nézetnél?",
    flavor: "prototype",
    widths: [390, 768, 1280],
    panes: [
      {
        id: "a",
        label: "Régi állapot",
        folder: "old",
        entry: "index.html",
        files: [
          { path: "old/index.html", content: utf8(cartHtml("old")) },
          { path: "old/style.css", content: utf8(cartCss(true)) },
          { path: "old/app.js", content: utf8(cartJs) },
        ],
      },
      {
        id: "b",
        label: "Új állapot",
        folder: "new",
        entry: "index.html",
        files: [
          { path: "new/index.html", content: utf8(cartHtml("new")) },
          { path: "new/style.css", content: utf8(cartCss(false)) },
          { path: "new/app.js", content: utf8(cartJs) },
        ],
      },
    ],
  },
]
