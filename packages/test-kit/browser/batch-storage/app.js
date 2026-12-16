const storageKey = "batch-storage-review-v1"
const firstNote = "A Leírás mező túl széles."
const secondNote = "A Mentés gomb mobilon lelóg."
const encoder = new TextEncoder()

const frames = Array.from({ length: 26 }, (_, index) => {
  const id = `frame-${String(index + 1).padStart(2, "0")}`
  return {
    id, page: `Admin page ${String(Math.floor(index / 2) + 1)}`,
    image: { path: `${id}.png`, width: index % 2 === 0 ? 1280 : 390, commit: "original" },
  }
})

const agentMark = {
  n: 1,
  x: 0.1, y: 0.2, w: 0.3, h: 0.4, frameId: "frame-01", author: "agent",
  note: "Does the cart button have enough space?",
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let code = index
  for (let bit = 0; bit < 8; bit += 1) code = (code & 1) === 1 ? 0xedb88320 ^ (code >>> 1) : code >>> 1
  return code >>> 0
})

function crc32(bytes) {
  let code = 0xffffffff
  for (const byte of bytes) code = crcTable[(code ^ byte) & 0xff] ^ (code >>> 8)
  return (code ^ 0xffffffff) >>> 0
}

function localHeader(name, bytes, checksum) {
  const nameBytes = encoder.encode(name)
  const header = new Uint8Array(30 + nameBytes.length)
  const view = new DataView(header.buffer)
  view.setUint32(0, 0x04034b50, true)
  view.setUint16(4, 20, true)
  view.setUint16(12, 0x21, true)
  view.setUint32(14, checksum, true)
  view.setUint32(18, bytes.length, true)
  view.setUint32(22, bytes.length, true)
  view.setUint16(26, nameBytes.length, true)
  header.set(nameBytes, 30)
  return header
}

function centralHeader(name, bytes, checksum, offset) {
  const nameBytes = encoder.encode(name)
  const header = new Uint8Array(46 + nameBytes.length)
  const view = new DataView(header.buffer)
  view.setUint32(0, 0x02014b50, true)
  view.setUint16(4, 20, true)
  view.setUint16(6, 20, true)
  view.setUint16(12, 0x21, true)
  view.setUint32(16, checksum, true)
  view.setUint32(20, bytes.length, true)
  view.setUint32(24, bytes.length, true)
  view.setUint16(28, nameBytes.length, true)
  view.setUint32(42, offset, true)
  header.set(nameBytes, 46)
  return header
}

function zipArchive(entries) {
  const parts = []
  const central = []
  let offset = 0
  for (const { name, bytes } of entries) {
    const checksum = crc32(bytes)
    const local = localHeader(name, bytes, checksum)
    parts.push(local, bytes)
    central.push(centralHeader(name, bytes, checksum, offset))
    offset += local.length + bytes.length
  }
  const centralSize = central.reduce((size, part) => size + part.length, 0)
  const end = new Uint8Array(22)
  const view = new DataView(end.buffer)
  view.setUint32(0, 0x06054b50, true)
  view.setUint16(8, central.length, true)
  view.setUint16(10, central.length, true)
  view.setUint32(12, centralSize, true)
  view.setUint32(16, offset, true)
  const all = [...parts, ...central, end]
  const archive = new Uint8Array(all.reduce((size, part) => size + part.length, 0))
  let position = 0
  for (const part of all) {
    archive.set(part, position)
    position += part.length
  }
  return archive
}

async function pictureBytes(width, color) {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = 24
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("nincs rajzfelület")
  context.fillStyle = `rgb(${String(color)}, 80, 120)`
  context.fillRect(0, 0, width, 24)
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result === null) reject(new Error("nem készült kép"))
      else resolve(result)
    }, "image/png")
  })
  return new Uint8Array(await blob.arrayBuffer())
}

async function requestJson(path, init) {
  const response = await fetch(path, init)
  const value = await response.json()
  if (!response.ok) throw new Error(`sikertelen kérés: ${path} (${String(response.status)}) ${JSON.stringify(value)}`)
  return value
}

async function uploadBatch() {
  const meta = {
    sessionId: "review-session", title: "Product card", question: "Does the card fit?",
    issueKey: "SHOP-101", page: "Product card", tags: ["layout"],
    kind: "batch", frames, markers: [agentMark],
  }
  const entries = await Promise.all(frames.map(async ({ image }, index) => ({
    name: image.path, bytes: await pictureBytes(image.width, index),
  })))
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  body.append("file", new Blob([zipArchive(entries)], { type: "application/zip" }), "batch.zip")
  const result = await requestJson("/api/reviews/", { method: "POST", headers: { "X-Review-Desk": "1" }, body })
  if (typeof result.reviewId !== "string") throw new Error("nincs azonosító a feltöltés válaszában")
  return result.reviewId
}

async function setFrameResults(reviewId) {
  const results = [
    { id: "frame-01", verdict: "change", note: firstNote },
    { id: "frame-02", verdict: "change", note: secondNote },
    ...frames.slice(2).map(({ id }) => ({ id, verdict: "ok" })),
  ]
  for (const { id, verdict, note } of results) {
    await requestJson(`/api/reviews/${reviewId}/frames/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(note === undefined ? { verdict } : { verdict, note }),
    })
  }
}

function frameCard(frame) {
  const card = document.createElement("article")
  card.className = "frame-card"
  card.dataset.frame = frame.id
  card.dataset.verdict = frame.verdict === "change" ? "change" : "ok"

  const shot = document.createElement("img")
  shot.className = "shot"
  shot.src = frame.shot.src
  shot.alt = frame.page

  const head = document.createElement("div")
  head.className = "frame-head"
  const idLabel = document.createElement("span")
  idLabel.className = "frame-id"
  idLabel.textContent = frame.id
  const badge = document.createElement("span")
  badge.className = "verdict-badge"
  badge.dataset.verdictBadge = frame.id
  badge.textContent = frame.verdict === "change" ? "Változtatás" : "Rendben"
  head.append(idLabel, badge)

  const page = document.createElement("p")
  page.className = "frame-page"
  page.textContent = frame.page

  card.append(shot, head, page)
  if (frame.note !== undefined) {
    const note = document.createElement("p")
    note.className = "frame-note"
    note.dataset.note = frame.id
    note.textContent = frame.note
    card.append(note)
  }
  return card
}

function renderDecision(decision) {
  const section = document.getElementById("decision")
  if (!(section instanceof HTMLElement)) throw new Error("hiányzó a döntés sáv")
  if (decision === undefined) {
    section.hidden = true
    return
  }
  section.hidden = false
  const id = section.querySelector("[data-decision-id]")
  const option = section.querySelector("[data-decision-option]")
  if (!(id instanceof HTMLElement) || !(option instanceof HTMLElement)) throw new Error("hiányzó a döntés sáv elemei")
  id.textContent = decision.id
  id.dataset.decisionId = decision.id
  option.textContent = decision.optionLabel
}

function render(state) {
  const batch = document.getElementById("batch")
  const grid = document.getElementById("frames")
  if (!(batch instanceof HTMLElement) || !(grid instanceof HTMLElement)) throw new Error("hiányzó a mérőoldal felülete")
  if (!Array.isArray(state.frames)) throw new Error("nincs képlista a tárolt állapotban")
  batch.dataset.reviewId = state.id
  batch.dataset.state = JSON.stringify(state)
  grid.innerHTML = ""
  for (const frame of state.frames) grid.append(frameCard(frame))
  renderDecision(state.decision)
}

async function run() {
  document.body.dataset.run = "loading"
  const saved = sessionStorage.getItem(storageKey)
  let reviewId
  if (saved === null) {
    reviewId = await uploadBatch()
    await setFrameResults(reviewId)
    await requestJson(`/api/reviews/${reviewId}/frames/finish`, { method: "POST", headers: { "content-type": "application/json" } })
    sessionStorage.setItem(storageKey, JSON.stringify({ reviewId }))
  } else {
    const parsed = JSON.parse(saved)
    reviewId = typeof parsed === "object" && parsed !== null && typeof parsed.reviewId === "string"
      ? parsed.reviewId
      : undefined
    if (reviewId === undefined) throw new Error("nincs azonosító a munkamenetben")
  }
  render(await requestJson(`/fixture/state/${reviewId}`))
  document.body.dataset.run = "ready"
}

run().catch((error) => {
  document.body.dataset.run = `error: ${String(error)}`
})
