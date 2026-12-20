const params = new URLSearchParams(window.location.search)
const token = params.get("token") ?? ""
const list = document.getElementById("lista")
const draftLine = document.getElementById("piszkozat")
const pickingButton = document.getElementById("kijeloles")
const frame = document.getElementById("keret")
const fitButton = document.getElementById("szelesseg-illesztes")
const fixedButton = document.getElementById("szelesseg-390")
const measuredWidth = document.getElementById("mert-szelesseg")

if (
  !(list instanceof HTMLElement) ||
  !(draftLine instanceof HTMLElement) ||
  !(pickingButton instanceof HTMLElement) ||
  !(frame instanceof HTMLIFrameElement) ||
  !(fitButton instanceof HTMLButtonElement) ||
  !(fixedButton instanceof HTMLButtonElement) ||
  !(measuredWidth instanceof HTMLElement)
) {
  throw new Error("hiányzó elem")
}

const marks = [
  ...(params.has("pick") ? [] : [{ id: "sor-20", n: 1, selector: "#sor-20", note: "Huszadik sor" }]),
  { id: "fejlec", n: 2, selector: "#fejlec", note: "Rögzített fejléc" },
  { id: "ragados", n: 3, selector: "#ragados", note: "Ragadós sáv" },
  { id: "kilogo", n: 4, selector: "#kilogo", note: "Kilógó gyerek" },
]

const badges = new Map()
function addBadge(mark) {
  const row = document.createElement("li")
  const number = document.createElement("span")
  number.className = "szam"
  number.textContent = String(mark.n)
  const note = document.createElement("span")
  note.textContent = mark.note
  const badge = document.createElement("span")
  badge.className = "nem-latszik"
  badge.hidden = true
  badge.textContent = "Most nem látszik"
  row.append(number, note, badge)
  list.appendChild(row)
  badges.set(mark.id, badge)
}
for (const mark of marks) addBadge(mark)

function postMarks() {
  frame.contentWindow.postMessage(
    {
      desk: "marks",
      token,
      visible: true,
      marks: marks.map((mark) => ({
        id: mark.id,
        n: mark.n,
        selector: mark.selector,
        selected: false,
        x: 0,
        y: 0,
        w: 1,
        h: 1,
      })),
      draft: null,
    },
    "*",
  )
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isFractionRect(value) {
  return (
    isRecord(value) &&
    ["x", "y", "w", "h"].every(
      (name) =>
        typeof value[name] === "number" &&
        Number.isFinite(value[name]) &&
        value[name] >= 0 &&
        value[name] <= 1,
    )
  )
}

function parseFrameMessage(data) {
  if (!isRecord(data) || data.token !== token) return null
  if (data.desk === "ready") return { desk: "ready" }
  if (data.desk === "draft-cancel") return { desk: "draft-cancel" }
  if (data.desk === "status") {
    if (typeof data.width !== "number" || !Array.isArray(data.found)) return null
    if (!data.found.every((id) => typeof id === "string")) return null
    return { desk: "status", width: data.width, found: data.found }
  }
  if (data.desk === "draft") {
    if (
      !isRecord(data.anchor) ||
      typeof data.anchor.selector !== "string" ||
      data.anchor.selector.length < window.selectorLimits.minSelectorLength ||
      data.anchor.selector.length > window.selectorLimits.maxSelectorLength ||
      typeof data.anchor.text !== "string" ||
      typeof data.width !== "number" ||
      !Number.isInteger(data.width) ||
      data.width < 1 ||
      !isFractionRect(data.view) ||
      !isFractionRect(data)
    ) {
      return null
    }
    return { desk: "draft", selector: data.anchor.selector }
  }
  return null
}

let picking = false

window.addEventListener("message", (event) => {
  if (event.source !== frame.contentWindow) return
  const message = parseFrameMessage(event.data)
  if (!message) return
  if (message.desk === "ready") postMarks()
  else if (message.desk === "status") {
    for (const [id, badge] of badges) badge.hidden = message.found.includes(id)
    measuredWidth.textContent = String(message.width)
  } else if (message.desk === "draft") {
    draftLine.textContent = message.selector
    if (params.has("pick") && !marks.some((mark) => mark.id === "sor-20")) {
      const mark = { id: "sor-20", n: 1, selector: message.selector, note: "Huszadik sor" }
      marks.unshift(mark)
      addBadge(mark)
    }
    postMarks()
  } else if (message.desk === "draft-cancel") draftLine.textContent = "nincs"
})

function applyWidth(width) {
  fitButton.setAttribute("aria-pressed", String(width === "fit"))
  fixedButton.setAttribute("aria-pressed", String(width === "fixed"))
  frame.style.width = width === "fit" ? "100%" : "390px"
}

fitButton.addEventListener("click", () => applyWidth("fit"))
fixedButton.addEventListener("click", () => applyWidth("fixed"))

pickingButton.addEventListener("click", () => {
  picking = !picking
  if (picking) draftLine.textContent = "nincs"
  pickingButton.textContent = picking ? "Kijelölés vége" : "Jelölés rajzolása"
  frame.contentWindow.postMessage({ desk: "mode", token, picking }, "*")
})

fetch("/keret")
  .then((response) => {
    if (!response.ok) throw new Error("nem töltődött a keretdokumentum")
    return response.text()
  })
  .then((text) => {
    frame.srcdoc = text
  })
