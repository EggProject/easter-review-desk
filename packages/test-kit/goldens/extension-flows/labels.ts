// Frozen session text, typography, baselines and bounds measured at DPR 2 before retiring the reference pages.
const type12px = {fontFamily: "\"Geist Variable\", sans-serif", fontSize: "12px", fontWeight: "500", lineHeight: "16px"}

const bekuldesekHozzarendeles = [
  { ...type12px, text: "s-coord", left: 297, baseline: 3031.53125, box: {x: 288, y: 3017.53125, width: 61.515625, height: 20} },
] as const

// D-0010 follow-up: the approved wrapping card grid shortens the preceding group.
// The badge itself keeps its frozen text, inset, type, baseline offset and size.
const gridLabels = bekuldesekHozzarendeles.map(label => {
  const y = 2233.90625
  return { ...label, box: { ...label.box, y }, baseline: y + (label.baseline - label.box.y) }
})

const html = [
  { ...type12px, text: "s-w27", left: 512.2890625, baseline: 117.5, box: {x: 503.2890625, y: 104, width: 52.890625, height: 20} },
] as const

export const sessionLabels = {
  "bekuldesek-hozzarendeles.png": gridLabels,
  "bekuldesek.png": gridLabels,
  "html-ket-allapot.png": [{ ...type12px, text: "s-coord", left: 512.2890625, baseline: 117.5, box: {x: 503.2890625, y: 104, width: 61.515625, height: 20} }],
  "html-valtozatok.png": [{ ...type12px, text: "s-w22", left: 540.203125, baseline: 117.5, box: {x: 531.203125, y: 104, width: 54.4140625, height: 20} }],
  "html.png": html,
  "jeloles-html-kep.png": html,
  "jeloles-html.png": html,
} as const
