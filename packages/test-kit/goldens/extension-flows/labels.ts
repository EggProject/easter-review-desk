// Session text and type from #533. Bounds and baselines measured with EggProject at DPR 2 for #127.
const type12px = {fontFamily: "Roboto, -apple-system, BlinkMacSystemFont, system-ui, sans-serif", fontSize: "12px", fontWeight: "500", lineHeight: "16px"}

// The D-0010 wrapping grid and its session badge in the released Roboto face.
const gridLabels = [
  { ...type12px, text: "s-coord", left: 297, baseline: 2247.90625, box: {x: 288, y: 2233.90625, width: 59.03125, height: 20} },
] as const

const html = [
  { ...type12px, text: "s-w27", left: 509.4921875, baseline: 118, box: {x: 500.4921875, y: 104, width: 50.8046875, height: 20} },
] as const

export const sessionLabels = {
  "bekuldesek-hozzarendeles.png": gridLabels,
  "bekuldesek.png": gridLabels,
  "html-ket-allapot.png": [{ ...type12px, text: "s-coord", left: 509.4921875, baseline: 118, box: {x: 500.4921875, y: 104, width: 59.03125, height: 20} }],
  "html-valtozatok.png": [{ ...type12px, text: "s-w22", left: 533.859375, baseline: 118, box: {x: 524.859375, y: 104, width: 50.8046875, height: 20} }],
  "html.png": html,
  "jeloles-html-kep.png": html,
  "jeloles-html.png": html,
} as const
