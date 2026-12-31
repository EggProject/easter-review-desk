// The footer button of the sidebar: the product's notification permission control.
export const footer = { product: "Értesítések engedélyezése" }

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
  // EggProject at DPR 2 with the same four controls as the original queue.
  dark: {
    background: { backgroundColor: "oklab(0.178981 0.0012032 -0.00497189)", borderColor: "rgb(42, 46, 56)", color: "rgb(236, 231, 218)" },
    preview: { backgroundColor: "rgba(0, 0, 0, 0)", borderColor: "rgb(42, 46, 56)", color: "rgb(236, 231, 218)" },
    selected: { backgroundColor: "oklab(0.999994 0.0000455678 0.0000200868 / 0.0254902)", borderColor: "rgba(0, 0, 0, 0)", color: "rgb(236, 231, 218)" },
    sidebar: { backgroundColor: "oklab(0.158556 0.000253895 -0.0110481)", borderColor: "rgb(42, 46, 56)", color: "rgb(236, 231, 218)" },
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
