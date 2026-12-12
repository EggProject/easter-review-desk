export type SamplePage =
  | "product-grid"
  | "checkout-contact"
  | "checkout-shipping"
  | "cart"
  | "carousel"
  | "audio-card"
  | "category-menu"
  | "product-list"
  | "admin"
  | "header"
type Region = { x: number; y: number; w: number; h: number }
type Box = Region
type Drawing = { content: string; height: number; boxes?: Record<string, Box> }
type Draw = (width: number, variant: string) => Drawing

export const ADMIN_PAGES = [
  { id: "dashboard", name: "Vezérlőpult" },
  { id: "products", name: "Termékek" },
  { id: "product-edit", name: "Termék szerkesztése" },
  { id: "orders", name: "Rendelések" },
  { id: "order-detail", name: "Rendelés részletei" },
  { id: "customers", name: "Vásárlók" },
  { id: "coupons", name: "Kuponok" },
  { id: "analytics-revenue", name: "Elemzés: bevétel" },
  { id: "analytics-products", name: "Elemzés: termékek" },
  { id: "settings", name: "Beállítások" },
  { id: "users", name: "Felhasználók" },
  { id: "conversations", name: "Beszélgetések" },
  { id: "login", name: "Belépés" },
]
const products = [
  ["Kerámia bögre", "3 490 Ft"],
  ["Lenvászon kötény", "8 990 Ft"],
  ["Bambusz vágódeszka", "5 490 Ft"],
  ["Levendulás illatgyertya", "4 290 Ft"],
  ["Pamut konyharuha", "2 190 Ft"],
  ["Üveg tárolódoboz", "3 990 Ft"],
  ["Fa keverőkanál", "1 490 Ft"],
  ["Kávéscsésze, 2 db", "6 490 Ft"],
]
const tints = ["#e6eee8", "#f3e8d9", "#e4edf0", "#eee5ef"]
export const SAMPLE_SCREEN_VARIANTS: Readonly<
  Record<SamplePage, readonly string[]>
> = {
  "product-grid": ["price-top", "price-bottom"],
  "checkout-contact": ["with-country", "without-country"],
  "checkout-shipping": ["spec", "result"],
  cart: ["reference", "ours"],
  carousel: ["current", "arrows-edge", "arrows-header", "dots"],
  "audio-card": ["current", "play-overlay", "play-chip"],
  "category-menu": ["default"],
  "product-list": ["skeleton", "loaded"],
  admin: ADMIN_PAGES.map((page) => page.id),
  header: ["badge-teal", "badge-red"],
}
const rect = (
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  rx = 4
) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`
function text(
  x: number,
  y: number,
  value: string,
  width: number,
  size = 14,
  fill = "#222222"
): string {
  const limit = Math.max(0, Math.floor(width / (size * 0.55)))
  const clipped =
    value.length > limit ? `${value.slice(0, Math.max(0, limit - 1))}…` : value
  const escaped = clipped
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
  return `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}">${escaped}</text>`
}
function button(x: number, y: number, w: number, label: string): string {
  return (
    rect(x, y, w, 34, "#65a30d") +
    text(x + 10, y + 22, label, w - 20, 13, "#ffffff")
  )
}
function columns(width: number): number {
  if (width < 600) return 1
  if (width < 1100) return 2
  return 4
}
function header(width: number, badge = ""): string {
  let result = rect(0, 0, width, 58, "#0d9488", 0)
  result += text(20, 37, "Zöldpolc", 120, 21, "#ffffff")
  if (width >= 600)
    result +=
      rect(160, 12, Math.min(320, width - 330), 34, "#ffffff", 17) +
      text(176, 34, "Otthon & konyha", 120, 13, "#555555")
  result += `<path d="M${width - 100} 23 h18 l-2 12 h-14 z M${width - 97} 23 q6 -12 12 0" fill="none" stroke="#ffffff" stroke-width="2"/>`
  result += text(width - 74, 36, "Kosár", 54, 14, "#ffffff")
  if (badge)
    result +=
      `<circle cx="${width - 81}" cy="16" r="10" fill="${badge}"/>` +
      text(width - 84, 20, "2", 10, 11, "#ffffff")
  return result
}
function productCard(
  x: number,
  y: number,
  w: number,
  index: number,
  variant: string
): { content: string; price: Box; bottom: Box } {
  const product = products[index % products.length]
  const priceY = variant === "price-top" ? y + 177 : y + 224
  const price = { x: x + 12, y: priceY - 15, w: 70, h: 18 }
  const bottom = { x: x + 10, y: y + 194, w: w - 20, h: 40 }
  let content = rect(x, y, w, 244, "#ffffff")
  content += rect(x + 10, y + 10, w - 20, 125, tints[index % 4])
  content += `<circle cx="${x + w / 2}" cy="${y + 72}" r="32" fill="#ffffff" opacity="0.7"/>`
  content += `<path d="M${x + w / 2 - 18} ${y + 60} h36 l-4 30 h-28 z" fill="#0d9488" opacity="0.6"/>`
  content += text(x + 12, y + 155, product[0], w - 24, 14)
  content += text(
    price.x,
    priceY,
    product[1],
    78,
    variant === "price-top" ? 12 : 14
  )
  if (variant !== "price-top")
    content += button(x + w - 100, y + 198, 88, "Kosárba")
  return { content, price, bottom }
}
function grid(width: number, variant: string, count: number): Drawing {
  const cols = columns(width)
  const cardWidth = (width - 40 - (cols - 1) * 16) / cols
  const y = 110
  let content = header(width) + text(20, 91, "Termékek", width - 40, 20)
  let boxes: Record<string, Box> = {}
  for (let i = 0; i < count; i++) {
    const card = productCard(
      20 + (i % cols) * (cardWidth + 16),
      y + Math.floor(i / cols) * 260,
      cardWidth,
      i,
      variant
    )
    content += card.content
    if (i === 0) boxes = { price: card.price, "card-bottom": card.bottom }
  }
  return { content, height: y + Math.ceil(count / cols) * 260 + 10, boxes }
}
function drawProductGrid(width: number, variant: string): Drawing {
  return grid(width, variant, width < 600 ? 4 : 8)
}
function drawProductList(width: number, variant: string): Drawing {
  if (variant === "loaded") {
    const drawing = grid(width, "price-bottom", width < 600 ? 4 : 8)
    return { ...drawing, boxes: {} }
  }
  let content = header(width) + text(20, 91, "Termékek", width - 40, 20)
  for (let i = 0; i < 3; i++)
    content += rect(20 + i * 100, 110, 96, 96, "#d1d5db")
  content +=
    rect(20, 220, 220, 12, "#d1d5db") + rect(20, 242, 150, 12, "#d1d5db")
  return { content, height: 280 }
}
function arrow(cx: number, cy: number, direction: number, radius = 16): string {
  return `<circle cx="${cx}" cy="${cy}" r="${radius}" fill="#0d9488"/><path d="M${cx - direction * 4} ${cy - 6} l${direction * 7} 6 l${-direction * 7} 6" fill="none" stroke="#ffffff" stroke-width="2"/>`
}
function drawCarousel(width: number, variant: string): Drawing {
  const cols = columns(width)
  const cardWidth = (width - 40 - (cols - 1) * 16) / cols
  let content =
    header(width) + text(20, 91, "Nemrég megnézett termékek", width - 130, 20)
  for (let i = 0; i < cols; i++)
    content += productCard(
      20 + i * (cardWidth + 16),
      110,
      cardWidth,
      i,
      "price-bottom"
    ).content
  if (variant === "current") content += arrow(width / 2, 388, 1, 24)
  if (variant === "arrows-edge")
    content += arrow(20, 230, -1) + arrow(width - 20, 230, 1)
  if (variant === "arrows-header")
    content += arrow(width - 62, 84, -1) + arrow(width - 24, 84, 1)
  if (variant === "dots")
    for (let i = 0; i < 3; i++)
      content += `<circle cx="${width / 2 + (i - 1) * 20}" cy="382" r="5" fill="${i === 0 ? "#0d9488" : "#d1d5db"}"/>`
  return { content, height: 430 }
}
function drawAudioCard(width: number, variant: string): Drawing {
  const w = Math.min(360, width - 40)
  let content =
    header(width) + text(20, 91, "Vásárlói vélemény", width - 40, 20)
  content +=
    rect(20, 110, w, 244, "#ffffff") + rect(30, 120, w - 20, 150, "#e4edf0")
  content +=
    text(32, 299, "Kovács Anna", w - 24, 16) + text(32, 326, "0:42", w - 24)
  if (variant === "play-overlay")
    content += `<circle cx="${20 + w / 2}" cy="195" r="24" fill="#0d9488"/><path d="M${16 + w / 2} 184 v22 l17 -11 z" fill="#ffffff"/>`
  if (variant === "play-chip")
    content +=
      rect(38, 128, 112, 28, "#0d9488", 14) +
      `<path d="M48 135 v14 l11 -7 z" fill="#ffffff"/>` +
      text(65, 147, "Lejátszás", 78, 12, "#ffffff")
  return { content, height: 380 }
}
function drawCheckoutContact(width: number, variant: string): Drawing {
  const fields = ["E-mail cím", "Telefonszám", "Vezetéknév", "Keresztnév"]
  if (variant === "with-country") fields.push("Ország")
  const fieldWidth = Math.min(width - 48, 500)
  let content =
    header(width) +
    text(
      24,
      90,
      "1 Adatok     2 Szállítás     3 Fizetés",
      width - 48,
      14,
      "#0d9488"
    )
  content += text(24, 125, "Kapcsolattartási adatok", width - 48, 20)
  let country: Box | undefined
  fields.forEach((field, i) => {
    const y = 145 + i * 78
    content +=
      text(24, y + 14, field, fieldWidth, 14) +
      rect(24, y + 22, fieldWidth, 40, "#ffffff")
    if (field === "Ország") country = { x: 24, y, w: fieldWidth, h: 62 }
  })
  const bottom = 145 + fields.length * 78
  content += button(24, bottom, 100, "Tovább")
  return {
    content,
    height: bottom + 58,
    boxes: country ? { "country-field": country } : {},
  }
}
function drawCheckoutShipping(width: number, variant: string): Drawing {
  const methods = [
    ["Házhozszállítás", "1 490 Ft"],
    ["Csomagautomata", "990 Ft"],
  ]
  const rowWidth = Math.min(width - 48, 500)
  let content =
    header(width) +
    text(24, 90, "Pénztár · 3. lépés", width - 48, 14, "#0d9488") +
    text(24, 125, "Szállítási módok", width - 48, 20)
  methods.forEach(([method, fee], index) => {
    const y = 145 + index * 64
    content += rect(24, y, rowWidth, 56, "#ffffff")
    content += `<circle cx="44" cy="${y + 28}" r="7" fill="#ffffff" stroke="#0d9488"/>`
    content += text(60, y + 33, method, rowWidth - 132)
    if (variant === "result")
      content += text(24 + rowWidth - 90, y + 33, fee, 74)
  })
  const bottom = 145 + methods.length * 64 + 8
  content += button(24, bottom, 100, "Tovább")
  return { content, height: bottom + 58 }
}
function drawCart(width: number, variant: string): Drawing {
  const side = variant === "reference" && width >= 1100
  const rowWidth = side ? width * 0.58 : width - 48
  const count = variant === "reference" ? 3 : 2
  let content = header(width) + text(24, 91, "Kosár", width - 48, 20)
  for (let i = 0; i < count; i++) {
    const y = 110 + i * 86
    content +=
      rect(24, y, rowWidth, 76, "#ffffff") + rect(34, y + 8, 60, 60, tints[i])
    content += text(106, y + 29, products[i][0], rowWidth - 210, 14)
    content += text(106, y + 54, "1 db", 50, 12)
    content += text(
      24 + rowWidth - 88,
      y + 45,
      i === 2 ? "0 Ft" : products[i][1],
      80,
      14
    )
    if (i === 2)
      content +=
        rect(154, y + 38, 72, 22, "#e6eee8", 11) +
        text(160, y + 54, "Ajándék", 65, 12, "#0d9488")
  }
  const x = side ? width * 0.64 : 24
  const y = side ? 110 : 110 + count * 86
  const w = Math.min(340, width - x - 24)
  content += rect(x, y, w, 180, "#ffffff")
  ;["Részösszeg", "Szállítás", "Összesen"].forEach((label, i) => {
    content +=
      text(x + 16, y + 30 + i * 32, label, w - 130) +
      text(
        x + w - 95,
        y + 30 + i * 32,
        ["12 480 Ft", "1 490 Ft", "13 970 Ft"][i],
        80
      )
  })
  content += button(x + 16, y + 126, w - 32, "Tovább a pénztárhoz")
  return { content, height: Math.max(110 + count * 86, y + 180) + 24 }
}
function drawCategoryMenu(width: number): Drawing {
  const categories = [
    "Konyha",
    "Étkezés",
    "Textil",
    "Tárolás",
    "Illat és gyertya",
    "Fürdőszoba",
    "Ajándék",
  ]
  const list = { x: 20, y: 110, w: width - 40, h: categories.length * 54 }
  const nav = { x: 6, y: list.y + list.h + 12, w: width - 12, h: 62 }
  let content = header(width) + text(20, 91, "Kategóriák", width - 40, 20)
  categories.forEach((name, i) => {
    const y = list.y + i * 54
    content +=
      rect(list.x, y, list.w, 50, "#ffffff") +
      text(36, y + 31, name, width - 100)
    content += `<path d="M${width - 44} ${y + 18} l7 7 l-7 7" fill="none" stroke="#555555" stroke-width="2"/>`
  })
  content += rect(nav.x, nav.y, nav.w, nav.h, "#ffffff", 0)
  ;["Kezdőlap", "Kategóriák", "Kosár", "Fiók"].forEach((label, i) => {
    const x = nav.x + (i * nav.w) / 4
    const fill = i === 1 ? "#0d9488" : "#555555"
    content +=
      rect(x + nav.w / 8 - 7, nav.y + 8, 14, 14, fill, 3) +
      text(x + 4, nav.y + 46, label, nav.w / 4 - 8, 11, fill)
  })
  return {
    content,
    height: nav.y + nav.h + 6,
    boxes: { "category-list": list, "bottom-nav": nav },
  }
}
function drawHeader(width: number, variant: string): Drawing {
  let content = header(width, variant === "badge-red" ? "#dc2626" : "#0d9488")
  let y = 58
  if (width >= 600) {
    content +=
      rect(0, y, width, 42, "#ffffff", 0) +
      text(20, y + 27, "Újdonságok     Akciók     Kapcsolat", width - 40)
    y += 42
  }
  content +=
    rect(20, y + 20, width - 40, 150, "#e6eee8") +
    text(40, y + 100, "Őszi konyhai kollekció", width - 80, 22)
  return { content, height: y + 190 }
}
const tableHeadings: Record<string, string[]> = {
  products: ["Név", "Készlet", "Ár", "Állapot"],
  orders: ["Rendelés", "Vásárló", "Összeg", "Állapot"],
  customers: ["Név", "E-mail", "Rendelések", "Utolsó vásárlás"],
  coupons: ["Kód", "Kedvezmény", "Felhasználva", "Lejárat"],
  users: ["Név", "Szerep", "Utolsó belépés", "Állapot"],
  conversations: ["Vásárló", "Tárgy", "Üzenetek", "Frissítve"],
}
const tableRows: Record<string, string[][]> = {
  products: products
    .slice(0, 6)
    .map((p, i) => [p[0], `${12 + i} db`, p[1], "Aktív"]),
  orders: products
    .slice(0, 6)
    .map((_, i) => [
      `Rendelés ${i + 1}`,
      "Nagy Anna",
      `${i + 3} 490 Ft`,
      "Feldolgozás",
    ]),
  customers: products
    .slice(0, 6)
    .map((_, i) => [
      `Vásárló ${i + 1}`,
      `vevo${i + 1}@pelda.hu`,
      `${i + 1}`,
      "2026. 12. 05.",
    ]),
  coupons: products
    .slice(0, 6)
    .map((_, i) => [`OSZ${i + 1}`, "< 20%", `${i + 2}`, "2026. 12. 31."]),
  users: products
    .slice(0, 6)
    .map((_, i) => [
      `Munkatárs ${i + 1}`,
      "Szerkesztő",
      "2026. 12. 10.",
      "Aktív",
    ]),
  conversations: products
    .slice(0, 6)
    .map((_, i) => [
      `Vásárló ${i + 1}`,
      "Szállítás",
      `${i + 1}`,
      "2026. 12. 10.",
    ]),
}
const formFields: Record<string, string[]> = {
  "product-edit": ["Termék neve", "Ár", "Készlet", "Leírás"],
  "order-detail": ["Rendelés száma", "Vásárló", "Szállítási cím", "Állapot"],
  settings: ["Áruház neve", "Kapcsolati e-mail", "Pénznem", "Szállítási díj"],
  login: ["E-mail cím", "Jelszó"],
}
function adminTable(
  x: number,
  width: number,
  variant: string,
  mobile: boolean
): Drawing {
  const headings = tableHeadings[variant]
  const rows = tableRows[variant]
  const count = mobile ? 2 : 4
  const colWidth = width / count
  let content = ""
  ;[headings, ...rows].forEach((row, i) => {
    const y = 110 + i * 48
    content += rect(x, y, width, 46, i === 0 ? "#e4edf0" : "#ffffff")
    row.slice(0, count).forEach((cell, j) => {
      content += text(x + j * colWidth + 8, y + 29, cell, colWidth - 16, 12)
    })
  })
  return { content, height: 110 + 7 * 48 + 24 }
}
function adminForm(x: number, width: number, variant: string): Drawing {
  const fields = formFields[variant]
  const w = Math.min(width, 480)
  let content = ""
  if (variant === "login")
    content += rect(x - 10, 100, w + 20, fields.length * 76 + 70, "#ffffff")
  fields.forEach((field, i) => {
    const y = 110 + i * 76
    content += text(x, y + 14, field, w) + rect(x, y + 22, w, 40, "#ffffff")
  })
  const bottom = 110 + fields.length * 76
  content += button(x, bottom, 100, variant === "login" ? "Belépés" : "Mentés")
  return { content, height: bottom + 58 }
}
function adminChart(x: number, width: number, variant: string): Drawing {
  const tiles =
    variant === "dashboard"
      ? [
          ["Bevétel", "248 900 Ft"],
          ["Rendelések", "42"],
          ["Vásárlók", "36"],
        ]
      : [
          ["Heti bevétel", "186 400 Ft"],
          ["Átlagos kosár", "8 450 Ft"],
          ["Eladások", "28"],
        ]
  const heights =
    variant === "dashboard"
      ? [45, 80, 65, 110, 90, 130, 105]
      : [100, 50, 120, 75, 135, 85, 115]
  const tileWidth = (width - 20) / 3
  let content = ""
  tiles.forEach((tile, i) => {
    const tx = x + i * (tileWidth + 10)
    content +=
      rect(tx, 110, tileWidth, 70, "#ffffff") +
      text(tx + 8, 135, tile[0], tileWidth - 16, 12) +
      text(tx + 8, 160, tile[1], tileWidth - 16, 16)
  })
  content += rect(x, 195, width, 250, "#ffffff")
  if (variant === "analytics-products") {
    products.slice(0, 5).forEach((product, i) => {
      const y = 215 + i * 42
      content +=
        text(x + 12, y + 12, product[0], width * 0.4, 12) +
        rect(x + width * 0.45, y, width * (0.45 - i * 0.06), 16, "#0d9488")
    })
  } else {
    heights.forEach((h, i) => {
      const step = (width - 40) / 7
      const bx = x + 20 + i * step
      content +=
        rect(bx, 405 - h, Math.max(8, step - 10), h, "#0d9488") +
        text(bx, 426, ["H", "K", "Sze", "Cs", "P", "Szo", "V"][i], step, 11)
    })
  }
  return { content, height: 470 }
}
function drawAdmin(width: number, variant: string): Drawing {
  const login = variant === "login"
  const menu = width >= 600 && !login
  const x = menu ? 210 : 20
  const area = width - x - 20
  const page = ADMIN_PAGES.find((item) => item.id === variant)
  let result: Drawing
  if (tableHeadings[variant]) result = adminTable(x, area, variant, width < 600)
  else if (formFields[variant])
    result = adminForm(
      login ? Math.max(20, (width - 480) / 2) : x,
      login ? Math.min(480, width - 40) : area,
      variant
    )
  else result = adminChart(x, area, variant)
  const height = Math.max(result.height, menu ? 560 : 0)
  let content =
    rect(0, 0, width, 58, "#222222", 0) +
    text(20, 37, "Zöldpolc admin", width - 40, 20, "#ffffff")
  if (menu) {
    content += rect(0, 58, 190, height - 58, "#ffffff", 0)
    ADMIN_PAGES.forEach((item, i) => {
      const y = 65 + i * 36
      if (item.id === variant) content += rect(6, y, 178, 32, "#e6eee8")
      content += text(14, y + 21, item.name, 162, 12)
    })
  }
  content += text(x, 91, page?.name ?? "", area, 20) + result.content
  return { content, height }
}
const drawers: Record<SamplePage, Draw> = {
  "product-grid": drawProductGrid,
  "checkout-contact": drawCheckoutContact,
  "checkout-shipping": drawCheckoutShipping,
  cart: drawCart,
  carousel: drawCarousel,
  "audio-card": drawAudioCard,
  "category-menu": drawCategoryMenu,
  "product-list": drawProductList,
  admin: drawAdmin,
  header: drawHeader,
}
export function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
export function renderSampleScreen(spec: {
  page: SamplePage
  width: number
  variant: string
}): { svg: string; height: number; regions: Record<string, Region> } {
  const variants = SAMPLE_SCREEN_VARIANTS[spec.page]
  const variant = variants.includes(spec.variant) ? spec.variant : variants[0]
  const drawing = drawers[spec.page](spec.width, variant)
  const regions: Record<string, Region> = {}
  for (const [name, box] of Object.entries(drawing.boxes ?? {})) {
    const left = Math.max(0, box.x - 6)
    const top = Math.max(0, box.y - 6)
    const right = Math.min(spec.width, box.x + box.w + 6)
    const bottom = Math.min(drawing.height, box.y + box.h + 6)
    regions[name] = {
      x: left / spec.width,
      y: top / drawing.height,
      w: (right - left) / spec.width,
      h: (bottom - top) / drawing.height,
    }
  }
  const background = rect(0, 0, spec.width, drawing.height, "#f3f4f6", 0)
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${spec.width}" height="${drawing.height}" viewBox="0 0 ${spec.width} ${drawing.height}" font-family="system-ui, sans-serif">${background}${drawing.content}</svg>`,
    height: drawing.height,
    regions,
  }
}
