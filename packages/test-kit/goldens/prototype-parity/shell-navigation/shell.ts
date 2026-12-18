export const rectangles = {
  "kereso.png": [
    { x: 1025, y: 558, width: 161, height: 41 },
    { x: 1173, y: 1067, width: 160, height: 41 },
    { x: 891, y: 1316, width: 166, height: 40 },
    { x: 948, y: 1516, width: 160, height: 41 },
    { x: 1991, y: 208, width: 166, height: 40 },
  ],
  "varakozok-sotet.png": [
    { x: 1044, y: 569, width: 123, height: 17 },
    { x: 1204, y: 831, width: 128, height: 17 },
    { x: 1192, y: 1079, width: 123, height: 17 },
    { x: 910, y: 1327, width: 128, height: 17 },
    { x: 966, y: 1527, width: 123, height: 17 },
    { x: 1850, y: 219, width: 123, height: 17 },
  ],
  "dontesek.png": [
    { x: 1988, y: 372, width: 140, height: 20 },
    { x: 1988, y: 494, width: 140, height: 20 },
    { x: 1988, y: 616, width: 143, height: 20 },
    { x: 1988, y: 738, width: 142, height: 20 },
    { x: 1988, y: 860, width: 142, height: 20 },
    { x: 1988, y: 982, width: 140, height: 20 },
    { x: 1988, y: 1104, width: 142, height: 20 },
    { x: 1988, y: 1226, width: 142, height: 20 },
  ],
  "dontes-reszlet.png": [
    { x: 1971, y: 354, width: 141, height: 56 },
    { x: 1971, y: 476, width: 141, height: 56 },
    { x: 1971, y: 598, width: 141, height: 56 },
    { x: 1971, y: 720, width: 141, height: 57 },
    { x: 1971, y: 842, width: 141, height: 57 },
    { x: 1971, y: 964, width: 141, height: 56 },
    { x: 1971, y: 1086, width: 141, height: 57 },
    { x: 1971, y: 1208, width: 141, height: 57 },
  ],
}

// The two footer buttons of the sidebar: the prototype's demo button and the product's notification permission control.
export const footer = { prototype: "Új tétel érkezése (demó)", product: "Értesítések engedélyezése" }

// An overlay's blur carries a change of the footer artwork past the footer button. footprint.ts measures the pixels and
// the smallest rectangle around them and the button, and the two overlay scenes mask exactly this rectangle.
export const overlayFooter = { pixels: 51, rectangle: { x: 16, y: 1718, width: 478, height: 67 } }

const all = ["D-0008", "D-0007", "D-0006", "D-0005", "D-0004", "D-0003", "D-0002", "D-0001"]

export const decisions = {
  order: all,
  headings: ["Azonosító", "Döntés", "Tétel", "Issue", "Session", "Mikor", "Megjegyzés"],
  sessions: ["s-w27", "s-w27", "s-w30", "s-w22", "s-w22", "s-w27", "s-w22", "s-w22"],
  filters: [
    { query: "nyíl", expected: ["D-0008"] },
    { query: "Egyik sem", expected: ["D-0008", "D-0007", "D-0003", "D-0002", "D-0001"] },
    { query: "zzz", expected: [] },
    { query: "", expected: all },
    { outcome: "Változtatással", expected: ["D-0006"] },
    { outcome: "Elfogadva", expected: ["D-0005", "D-0004"] },
    { outcome: "Mind", issue: "SHOP-101", expected: ["D-0008", "D-0007", "D-0003"] },
    { issue: "SHOP-102", expected: ["D-0005", "D-0002"] },
    { outcome: "Elutasítva", expected: ["D-0002"] },
    { query: "szállítási", expected: ["D-0002"] },
    { query: "nyíl", expected: [] },
    { query: "", issue: "Minden issue", outcome: "Mind", expected: all },
  ],
  detail: {
    title: "Lapozó nyíl a termék-körhintán",
    question: "Hová kerüljön a lapozó nyíl a termék-körhintán?",
    note: "A sor alatti nyíl magasságot foglal, ez így nem jó.",
    option: "Egyik sem",
  },
}

export const theme = {
  parts: {
    background: '[data-slot="sidebar-inset"]',
    sidebar: '[data-slot="sidebar-inner"]',
    selected: 'section[aria-label="Várakozók"] [id^="inbox-row-"][aria-current="true"]',
    preview: 'section[aria-label="Előnézet"]',
  },
  dark: {
    background: { backgroundColor: "oklch(0.145 0 0)", borderColor: "oklch(1 0 0 / 0.1)", color: "oklch(0.985 0 0)" },
    preview: { backgroundColor: "rgba(0, 0, 0, 0)", borderColor: "oklch(1 0 0 / 0.1)", color: "oklch(0.985 0 0)" },
    selected: { backgroundColor: "oklab(0.269 0 0 / 0.5)", borderColor: "rgba(0, 0, 0, 0)", color: "oklch(0.985 0 0)" },
    sidebar: { backgroundColor: "oklch(0.205 0 0)", borderColor: "oklch(1 0 0 / 0.1)", color: "oklch(0.985 0 0)" },
  },
}

export const search = {
  query: "nyíl",
  selected: "Kosár oldal: a referencia és a miénk",
  groups: [
    { heading: "Tételek", items: ["Lapozó nyíl a termék-körhintán"] },
    { heading: "Döntések", items: ["D-0008 Egyik sem Lapozó nyíl a termék-körhintán"] },
  ],
}

const image = '[data-testid="image-viewer"]'

export const frame = {
  kinds: [
    { key: "r-price", kind: "before-after", viewer: image },
    { key: "r-checkout1", kind: "spec-vs-result", viewer: image },
    { key: "r-cart", kind: "reference-vs-ours", viewer: image },
    { key: "r-menu", kind: "single", viewer: image },
    { key: "r-carousel", kind: "variants", viewer: '[data-slot="card-title"]:text-is("Nyilak a cím sorában")' },
    { key: "r-shipping-text", kind: "text", viewer: '[data-testid="text-columns"]' },
    { key: "r-skeleton-video", kind: "video", viewer: '[data-testid="video-workspace"] video' },
    { key: "r-admin-batch", kind: "batch", viewer: '[role="group"][aria-label="Képszélesség"]' },
    { key: "r-cart-html", kind: "html", viewer: '[data-testid="html-viewer"] iframe' },
  ],
  controls: ["Vissza", "Teljes képernyő", "Előző váró", "Következő váró"],
}

export const leave = {
  review: "Termékkártya: az ár helye",
  option: "Elfogadom az újat",
  note: "Az ár a gomb alá csúszott.",
  description: "A beírt megjegyzés és a jelölés nem mentődik.",
  buttons: ["Maradok", "Eldobom"],
  paletteTarget: "Lapozó nyíl a termék-körhintán",
  arrival: "Friss tétel: kategóriasorok",
  decisionButtons: ["Elfogadom", "Elfogadom változtatással", "Egyik sem jó"],
  decisionNote: "Az ár kerüljön a név mellé.",
  comment: "Nézzük meg mobilon is.",
}

export const focus = {
  text: "ár helye",
  tabKeys: ["ArrowRight", "Enter", "ArrowRight", "Space", "ArrowLeft", "ArrowLeft"],
  radioKeys: ["ArrowDown", "Enter", "ArrowUp", "Space"],
}
