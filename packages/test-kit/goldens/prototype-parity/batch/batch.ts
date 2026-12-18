export const sessions = { "s-w22": "munkás 22" }

export const footerButton = { x: 16, y: 1720, width: 478, height: 64 }

const decided = [
  "Vezérlőpult · 390 px Rendben", "Vezérlőpult · 1440 px Rendben",
  "Termékek · 390 px Rendben", "Termékek · 1440 px Rendben",
]
const returnLabel = " Vissza a szerkesztőbe"
const reviewed = (...entries: string[]) => {
  const all = [...decided, ...entries]
  return `Átnézett képek (${String(all.length)}) ` + all.map((entry) => entry + returnLabel).join(" ")
}

const mark = "Jelölések 2 Te A Leírás mező túl széles."
const progress = (done: number) => `${String(done)} / 26 átnézve, 1 változtatás`
const question = "Törlöd a kép megjegyzését és 1 jelölését? A kép „Rendben” jelzést kap. Az agent jelölései megmaradnak. Mégse Törlöm"
const whole = "A mezők közti köz mobilon túl nagy."

export const agentMark = {
  n: 1, author: "agent", frameId: "f-dashboard-390", note: "Nézd meg a heti oszlopdiagramot a mobil vezérlőpulton.",
  x: 20 / 390, y: 195 / 470, w: 350 / 390, h: 250 / 470,
}

export const wide = { start: { x: 0.1, y: 0.55 }, end: { x: 0.9, y: 0.75 } }
export const circle = { start: { x: 0.15, y: 0.5 }, end: { x: 0.85, y: 0.8 } }
const note = "A Leírás mező túl széles."
const rectangle = { color: "blue", shape: "rect" }

export const scenes = {
  "sorozat.png": {
    frame: "f-product-edit-1440", user: { frameId: "f-product-edit-1440", note, ...rectangle }, drawn: wide, rectangles: [{ x: 1047, y: 219, width: 124, height: 17 }],
    facts: {
      heading: "Termék szerkesztése · 1440 px", progress: progress(6), marks: mark, whole: "",
      reviewed: reviewed("Termék szerkesztése · 390 px Rendben", "Termék szerkesztése · 1440 px Változtatás kell"),
      dialog: null, fullScreen: false,
    },
  },
  "sorozat-atnezett.png": {
    frame: "f-product-edit-390", user: { frameId: "f-product-edit-390", note: "A Mentés gomb mobilon lelóg.", color: "green", shape: "ellipse" }, drawn: circle, rectangles: [{ x: 1047, y: 219, width: 124, height: 17 }],
    facts: {
      heading: "Termék szerkesztése · 390 px", progress: progress(5), marks: "Jelölések 2 Te A Mentés gomb mobilon lelóg.", whole,
      reviewed: reviewed(`Termék szerkesztése · 390 px Változtatás kell ${whole}`),
      dialog: null, fullScreen: false,
    },
  },
  "sorozat-teljes.png": {
    frame: "f-product-edit-390", user: { frameId: "f-product-edit-390", note, ...rectangle }, drawn: wide, rectangles: [],
    facts: {
      heading: "Termék szerkesztése · 390 px", progress: null, marks: mark, whole, reviewed: null, dialog: null, fullScreen: true,
    },
  },
  "sorozat-rendben-kerdes.png": {
    frame: "f-product-edit-390", user: { frameId: "f-product-edit-390", note, ...rectangle }, drawn: wide, rectangles: [{ x: 1029, y: 208, width: 161, height: 40 }],
    facts: {
      heading: "Termék szerkesztése · 390 px", progress: progress(5), marks: mark, whole,
      reviewed: reviewed(`Termék szerkesztése · 390 px Változtatás kell ${whole}`),
      dialog: question, fullScreen: false,
    },
  },
  "jeloles-sorozat.png": {
    frame: "f-dashboard-390", user: { frameId: "f-product-edit-1440", note, ...rectangle }, drawn: wide, rectangles: [{ x: 1047, y: 219, width: 124, height: 17 }],
    facts: {
      heading: "Vezérlőpult · 390 px", progress: progress(6),
      marks: "Jelölések 1 Agent Nézd meg a heti oszlopdiagramot a mobil vezérlőpulton.", whole: "",
      reviewed: reviewed("Termék szerkesztése · 390 px Rendben", "Termék szerkesztése · 1440 px Változtatás kell"),
      dialog: null, fullScreen: false,
    },
  },
} as const
