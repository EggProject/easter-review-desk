// Frozen session text, typography, baselines and bounds measured at DPR 2 before retiring the reference pages.
const type14px = {fontFamily: "\"Geist Variable\", sans-serif", fontSize: "14px", fontWeight: "400", lineHeight: "20px"}
const type12px = {fontFamily: "\"Geist Variable\", sans-serif", fontSize: "12px", fontWeight: "500", lineHeight: "16px"}

const dontesReszlet = [
  { ...type14px, text: "s-w27", left: 1008.046875, baseline: 195.5, box: {x: 1000.046875, y: 160, width: 77.46875, height: 61} },
  { ...type14px, text: "s-w27", left: 1008.046875, baseline: 256.5, box: {x: 1000.046875, y: 221, width: 77.46875, height: 61} },
  { ...type14px, text: "s-w30", left: 1008.046875, baseline: 317.5, box: {x: 1000.046875, y: 282, width: 77.46875, height: 61} },
  { ...type14px, text: "s-w22", left: 1008.046875, baseline: 378.5, box: {x: 1000.046875, y: 343, width: 77.46875, height: 61} },
  { ...type14px, text: "s-w22", left: 1008.046875, baseline: 439.5, box: {x: 1000.046875, y: 404, width: 77.46875, height: 61} },
  { ...type14px, text: "s-w27", left: 1008.046875, baseline: 500.5, box: {x: 1000.046875, y: 465, width: 77.46875, height: 61} },
  { ...type14px, text: "s-w22", left: 1008.046875, baseline: 561.5, box: {x: 1000.046875, y: 526, width: 77.46875, height: 61} },
  { ...type14px, text: "s-w22", left: 1008.046875, baseline: 622.5, box: {x: 1000.046875, y: 587, width: 77.46875, height: 60.5} },
] as const

const jelolesSorozat = [
  { ...type12px, text: "s-w22", left: 523.375, baseline: 118, box: {x: 514.375, y: 104, width: 54.421875, height: 20} },
] as const

const jelolesSzin = [
  { ...type12px, text: "s-w27", left: 561.5, baseline: 118, box: {x: 552.5, y: 104, width: 52.890625, height: 20} },
] as const

const jelolesSzoveg = [
  { ...type12px, text: "s-coord", left: 521.421875, baseline: 118, box: {x: 512.421875, y: 104, width: 61.515625, height: 20} },
] as const

const jelolesValtozat = [
  { ...type12px, text: "s-w27", left: 537.40625, baseline: 118, box: {x: 528.40625, y: 104, width: 52.890625, height: 20} },
] as const

const kereso = [
  { ...type12px, text: "s-w22", left: 521.640625, baseline: 293.25, box: {x: 512.640625, y: 279.25, width: 54.421875, height: 20} },
  { ...type12px, text: "s-coord", left: 601.734375, baseline: 423.5, box: {x: 592.734375, y: 409.5, width: 61.515625, height: 20} },
  { ...type12px, text: "s-w22", left: 595.640625, baseline: 523.75, box: {x: 586.640625, y: 509.75, width: 54.421875, height: 20} },
  { ...type12px, text: "s-coord", left: 454.5625, baseline: 648, box: {x: 445.5625, y: 634, width: 61.515625, height: 20} },
  { ...type12px, text: "s-w22", left: 482.484375, baseline: 748.25, box: {x: 473.484375, y: 734.25, width: 54.421875, height: 20} },
  { ...type12px, text: "s-w27", left: 454.5625, baseline: 848.5, box: {x: 445.5625, y: 834.5, width: 52.890625, height: 20} },
  { ...type12px, text: "s-w30", left: 538.421875, baseline: 978.75, box: {x: 529.421875, y: 964.75, width: 54.875, height: 20} },
  { ...type12px, text: "s-w30", left: 454.109375, baseline: 1079, box: {x: 445.109375, y: 1065, width: 54.875, height: 20} },
  { ...type12px, text: "s-w27", left: 559.765625, baseline: 1209.25, box: {x: 550.765625, y: 1195.25, width: 52.890625, height: 20} },
  { ...type12px, text: "s-w27", left: 535.671875, baseline: 1333.5, box: {x: 526.671875, y: 1319.5, width: 52.890625, height: 20} },
  { ...type12px, text: "s-w27", left: 479.8125, baseline: 1433.75, box: {x: 470.8125, y: 1419.75, width: 52.890625, height: 20} },
  { ...type12px, text: "s-coord", left: 463.6875, baseline: 1564, box: {x: 454.6875, y: 1550, width: 61.515625, height: 20} },
  { ...type12px, text: "s-coord", left: 1004.59375, baseline: 118, box: {x: 995.59375, y: 104, width: 61.515625, height: 20} },
] as const

export const sessionLabels = {
  "dontes-reszlet.png": dontesReszlet,
  "dontesek.png": dontesReszlet,
  "figyelmeztetes.png": [{ ...type12px, text: "s-w22", left: 597.375, baseline: 118, box: {x: 588.375, y: 104, width: 54.421875, height: 20} }],
  "jeloles-sorozat.png": jelolesSorozat,
  "jeloles-szin.png": jelolesSzin,
  "jeloles-szoveg.png": jelolesSzoveg,
  "jeloles-valtozat.png": jelolesValtozat,
  "keppar-huzo.png": jelolesSzin,
  "keppar-kulonbseg.png": jelolesSzin,
  "keppar-mobil.png": [{ ...type12px, text: "s-w27", left: 121.734375, baseline: 142, box: {x: 112.734375, y: 128, width: 52.890625, height: 20} }],
  "keppar.png": jelolesSzin,
  "kereso.png": kereso,
  "sorozat-atnezett.png": jelolesSorozat,
  "sorozat-rendben-kerdes.png": jelolesSorozat,
  "sorozat-teljes.png": jelolesSorozat,
  "sorozat.png": jelolesSorozat,
  "szoveg.png": jelolesSzoveg,
  "valtozatok-nagyitas.png": jelolesValtozat,
  "valtozatok.png": jelolesValtozat,
  "varakozok-sotet.png": [{ ...type12px, text: "s-w22", left: 521.640625, baseline: 293.25, box: {x: 512.640625, y: 279.25, width: 54.421875, height: 20} }, { ...type12px, text: "s-coord", left: 601.734375, baseline: 423.5, box: {x: 592.734375, y: 409.5, width: 61.515625, height: 20} }, { ...type12px, text: "s-w22", left: 595.640625, baseline: 523.75, box: {x: 586.640625, y: 509.75, width: 54.421875, height: 20} }, { ...type12px, text: "s-coord", left: 454.5625, baseline: 648, box: {x: 445.5625, y: 634, width: 61.515625, height: 20} }, { ...type12px, text: "s-w22", left: 482.484375, baseline: 748.25, box: {x: 473.484375, y: 734.25, width: 54.421875, height: 20} }, { ...type12px, text: "s-w27", left: 454.5625, baseline: 848.5, box: {x: 445.5625, y: 834.5, width: 52.890625, height: 20} }, { ...type12px, text: "s-w30", left: 538.421875, baseline: 978.75, box: {x: 529.421875, y: 964.75, width: 54.875, height: 20} }, { ...type12px, text: "s-w30", left: 454.109375, baseline: 1079, box: {x: 445.109375, y: 1065, width: 54.875, height: 20} }, { ...type12px, text: "s-w27", left: 559.765625, baseline: 1209.25, box: {x: 550.765625, y: 1195.25, width: 52.890625, height: 20} }, { ...type12px, text: "s-w27", left: 535.671875, baseline: 1333.5, box: {x: 526.671875, y: 1319.5, width: 52.890625, height: 20} }, { ...type12px, text: "s-w27", left: 479.8125, baseline: 1433.75, box: {x: 470.8125, y: 1419.75, width: 52.890625, height: 20} }, { ...type12px, text: "s-coord", left: 463.6875, baseline: 1564, box: {x: 454.6875, y: 1550, width: 61.515625, height: 20} }, { ...type12px, text: "s-w22", left: 924.5, baseline: 118, box: {x: 915.5, y: 104, width: 54.421875, height: 20} }],
  "varakozok.png": kereso,
  "video.png": [{ ...type12px, text: "s-w30", left: 511.84375, baseline: 118, box: {x: 502.84375, y: 104, width: 54.875, height: 20} }],
} as const
