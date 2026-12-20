import { desktop, parity, pngSize, viewport } from "../../../browser/prototype-parity/config.ts"
export const scene = {
  clock: "2026-12-11T21:30:00+01:00",
  colorScheme: parity.colorScheme,
  viewport: viewport,
  png: desktop,
} as const

export const sessions = { "s-coord": "koordinátor", "s-w22": "munkás 22", "s-w27": "munkás 27", "s-w30": "munkás 30" }

export const footerButton = { x: 16, y: 1720, width: 478, height: 64 }

// The prototype bundles offer these widths (docs/prototype/src/lib/sample-html.ts), after the fit entry.
export const widths = [390, 768, 1280] as const
export const widthItems = ["Illesztés", "390 px", "768 px", "1280 px"] as const
export const layoutItems = ["Egymás mellett", "Egymás alatt"] as const
export const typeLabels = { prototype: "HTML prototípus", mockup: "HTML mockup" } as const
export const mockup = { key: "r-cart-layout-html", cards: 3 } as const

// html-valtozatok.png waits for the variants product fix (issue 457) and is not part of this group.
export const viewers = [
  { filename: "html.png", key: "r-cart-html", session: "s-w27", frames: 1, bridgeAlert: true,
    headings: ["Új kosár oldal"], rectangles: [{ x: 1025, y: 218, width: 122, height: 17 }] },
  { filename: "html-ket-allapot.png", key: "r-cart-old-new-html", session: "s-coord", frames: 2, bridgeAlert: true,
    headings: ["Régi", "Új"], rectangles: [{ x: 1025, y: 218, width: 129, height: 17 }] },
] as const

// bekuldesek.png and bekuldesek-hozzarendeles.png: issue lines 472, 474, 515 and 516.
export const submissionsScene = {
  viewport: parity.submissions,
  png: pngSize(parity.submissions),
  footerButton: { x: 16, y: 2120, width: 478, height: 64 },
} as const

// run111 overlay_blur: under the open dialog's backdrop blur the footer button label also changes rows 2118, 2119
// and 2184 (x 100 to 348). Checking prototypes that differ only in that label reproduced all 51 pixels and their
// colors, with zero elsewhere, and the product capture equaled the retexted one byte for byte.
const blurredFooter = { x: 16, y: 2118, width: 478, height: 67 }

export const submissionScenes = [
  { filename: "bekuldesek.png", dialog: false, rectangles: [], mask: submissionsScene.footerButton },
  { filename: "bekuldesek-hozzarendeles.png", dialog: true, rectangles: [], mask: blurredFooter },
] as const

const cart = { id: "submission-cart", sent: "Beküldve: 25 perce" }
const checkout = { id: "submission-checkout", sent: "Beküldve: 1 órája", badges: [] }
const products = { id: "submission-products", sent: "Beküldve: 2 órája", badges: ["s-coord", "SHOP-101"] }

// The groups in order, each with its submissions in order and the target badges of each.
export const submissionGroups = {
  empty: {
    counter: "2",
    groups: [
      { title: "Nem hozzárendelt", cards: [{ ...cart, badges: [] }, checkout] },
      { title: "Hozzárendelt", cards: [products] },
    ],
  },
  populated: {
    counter: "1",
    groups: [
      { title: "Nem hozzárendelt", cards: [checkout] },
      { title: "Hozzárendelt", cards: [{ ...cart, badges: ["s-w27", "SHOP-101"] }, products] },
    ],
  },
} as const

export const assignDialog = {
  title: "Mihez tartozik?",
  description: "Beküldés: Kosár. Válassz munkamenetet, issue-t vagy mindkettőt. Az egyik is elég.",
  // "Nincs megadva" is a chosen entry, not a placeholder: the trigger keeps the foreground color.
  empty: { session: "Nincs megadva", issue: "Nincs megadva", save: false, placeholders: 0 },
  populated: { session: "s-w27", issue: "SHOP-101", save: true, placeholders: 0 },
  focus: "Hozzárendelt (2)",
} as const
