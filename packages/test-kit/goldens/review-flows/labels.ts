// Session text and type from #533. Bounds and baselines measured with EggProject at DPR 2 for #127.
const type14px = {fontFamily: "Roboto, -apple-system, BlinkMacSystemFont, system-ui, sans-serif", fontSize: "14px", fontWeight: "400", lineHeight: "20px"}
const type12px = {fontFamily: "Roboto, -apple-system, BlinkMacSystemFont, system-ui, sans-serif", fontSize: "12px", fontWeight: "500", lineHeight: "16px"}

const dontesReszlet = [
  { ...type14px, text: "s-w27", left: 1003.515625, baseline: 195.5, box: {x: 995.515625, y: 160, width: 76.65625, height: 61} },
  { ...type14px, text: "s-w27", left: 1003.515625, baseline: 256.5, box: {x: 995.515625, y: 221, width: 76.65625, height: 61} },
  { ...type14px, text: "s-w30", left: 1003.515625, baseline: 317.5, box: {x: 995.515625, y: 282, width: 76.65625, height: 61} },
  { ...type14px, text: "s-w22", left: 1003.515625, baseline: 378.5, box: {x: 995.515625, y: 343, width: 76.65625, height: 61} },
  { ...type14px, text: "s-w22", left: 1003.515625, baseline: 439.5, box: {x: 995.515625, y: 404, width: 76.65625, height: 61} },
  { ...type14px, text: "s-w27", left: 1003.515625, baseline: 500.5, box: {x: 995.515625, y: 465, width: 76.65625, height: 61} },
  { ...type14px, text: "s-w22", left: 1003.515625, baseline: 561.5, box: {x: 995.515625, y: 526, width: 76.65625, height: 61} },
  { ...type14px, text: "s-w22", left: 1003.515625, baseline: 622.5, box: {x: 995.515625, y: 587, width: 76.65625, height: 60.5} },
] as const

const jelolesSorozat = [
  { ...type12px, text: "s-w22", left: 518.25, baseline: 118, box: {x: 509.25, y: 104, width: 50.8125, height: 20} },
] as const

const jelolesSzin = [
  { ...type12px, text: "s-w27", left: 556.78125, baseline: 118, box: {x: 547.78125, y: 104, width: 50.8125, height: 20} },
] as const

const jelolesSzoveg = [
  { ...type12px, text: "s-coord", left: 515.90625, baseline: 118, box: {x: 506.90625, y: 104, width: 59.03125, height: 20} },
] as const

const jelolesValtozat = [
  { ...type12px, text: "s-w27", left: 533.859375, baseline: 118, box: {x: 524.859375, y: 104, width: 50.8125, height: 20} },
] as const

const kereso = [
  { ...type12px, text: "s-w22", left: 517.640625, baseline: 293.25, box: {x: 508.640625, y: 279.25, width: 50.8125, height: 20} },
  { ...type12px, text: "s-coord", left: 594.6875, baseline: 423.5, box: {x: 585.6875, y: 409.5, width: 59.03125, height: 20} },
  { ...type12px, text: "s-w22", left: 590.140625, baseline: 523.75, box: {x: 581.140625, y: 509.75, width: 50.8125, height: 20} },
  { ...type12px, text: "s-coord", left: 452.890625, baseline: 648, box: {x: 443.890625, y: 634, width: 59.03125, height: 20} },
  { ...type12px, text: "s-w22", left: 477.25, baseline: 748.25, box: {x: 468.25, y: 734.25, width: 50.8125, height: 20} },
  { ...type12px, text: "s-w27", left: 452.890625, baseline: 848.5, box: {x: 443.890625, y: 834.5, width: 50.8125, height: 20} },
  { ...type12px, text: "s-w30", left: 533.25, baseline: 978.75, box: {x: 524.25, y: 964.75, width: 50.8125, height: 20} },
  { ...type12px, text: "s-w30", left: 451.0625, baseline: 1079, box: {x: 442.0625, y: 1065, width: 50.8125, height: 20} },
  { ...type12px, text: "s-w27", left: 556.171875, baseline: 1209.25, box: {x: 547.171875, y: 1195.25, width: 50.8125, height: 20} },
  { ...type12px, text: "s-w27", left: 533.25, baseline: 1309.5, box: {x: 524.25, y: 1295.5, width: 50.8125, height: 20} },
  { ...type12px, text: "s-w27", left: 477.90625, baseline: 1409.75, box: {x: 468.90625, y: 1395.75, width: 50.8125, height: 20} },
  { ...type12px, text: "s-coord", left: 459.296875, baseline: 1540, box: {x: 450.296875, y: 1526, width: 59.03125, height: 20} },
  { ...type12px, text: "s-coord", left: 997.546875, baseline: 118, box: {x: 988.546875, y: 104, width: 59.03125, height: 20} },
] as const

export const sessionLabels = {
  "dontes-reszlet.png": dontesReszlet,
  "dontesek.png": dontesReszlet,
  "figyelmeztetes.png": [{ ...type12px, text: "s-w22", left: 590.75, baseline: 118, box: {x: 581.75, y: 104, width: 50.8125, height: 20} }],
  "jeloles-sorozat.png": jelolesSorozat,
  "jeloles-szin.png": jelolesSzin,
  "jeloles-szoveg.png": jelolesSzoveg,
  "jeloles-valtozat.png": jelolesValtozat,
  "keppar-huzo.png": jelolesSzin,
  "keppar-kulonbseg.png": jelolesSzin,
  "keppar-mobil.png": [{ ...type12px, text: "s-w27", left: 120.609375, baseline: 142, box: {x: 111.609375, y: 128, width: 50.8125, height: 20} }],
  "keppar.png": jelolesSzin,
  "kereso.png": kereso,
  "sorozat-atnezett.png": jelolesSorozat,
  "sorozat-rendben-kerdes.png": jelolesSorozat,
  "sorozat-teljes.png": jelolesSorozat,
  "sorozat.png": jelolesSorozat,
  "szoveg.png": jelolesSzoveg,
  "valtozatok-nagyitas.png": jelolesValtozat,
  "valtozatok.png": jelolesValtozat,
  "varakozok-sotet.png": [...kereso.slice(0, -1), { ...type12px, text: "s-w22", left: 920.5, baseline: 118, box: {x: 911.5, y: 104, width: 50.8125, height: 20} }],
  "varakozok.png": kereso,
  "video.png": [{ ...type12px, text: "s-w30", left: 507.671875, baseline: 118, box: {x: 498.671875, y: 104, width: 50.8125, height: 20} }],
} as const
