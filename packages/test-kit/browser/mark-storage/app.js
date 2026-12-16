const storageKey = "mark-storage-reviews-v1"
const colors = ["red", "blue", "green", "yellow", "purple"]
const shapes = ["rect", "ellipse"]
const encoder = new TextEncoder()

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

async function pictureBytes(width, height, fill, accent) {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("nincs rajzfelület")
  context.fillStyle = fill
  context.fillRect(0, 0, width, height)
  context.fillStyle = accent
  context.fillRect(Math.round(width * 0.08), Math.round(height * 0.18), Math.round(width * 0.34), Math.round(height * 0.44))
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result === null) reject(new Error("nem készült kép"))
      else resolve(result)
    }, "image/png")
  })
  return new Uint8Array(await blob.arrayBuffer())
}

function toDataUrl(bytes) {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:image/png;base64,${btoa(binary)}`
}

async function requestJson(path, init) {
  const response = await fetch(path, init)
  const value = await response.json()
  if (!response.ok) throw new Error(`sikertelen kérés: ${path} (${String(response.status)}) ${JSON.stringify(value)}`)
  return value
}

async function uploadItem(meta, archiveEntries, singleFile) {
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  if (archiveEntries !== undefined) {
    body.append("file", new Blob([zipArchive(archiveEntries)], { type: "application/zip" }), "csomag.zip")
  } else if (singleFile !== undefined) {
    body.append("file", singleFile.blob, singleFile.name)
  }
  const result = await requestJson("/api/reviews/", { method: "POST", headers: { "X-Review-Desk": "1" }, body })
  return result.reviewId
}

function supportsColor(kind, mark) {
  if (kind === "text") return false
  if (kind === "video" && (mark.w === 0 || mark.h === 0)) return false
  return true
}

function supportsShape(kind, mark) {
  if (kind === "text" || kind === "html" || mark.anchor !== undefined) return false
  if (kind === "video" && (mark.w === 0 || mark.h === 0)) return false
  return true
}

function frameElement(mark) {
  const frame = document.createElement("div")
  frame.className = "frame-box"
  frame.dataset.markFrame = mark.id
  frame.dataset.author = mark.author
  frame.dataset.color = mark.color ?? ""
  frame.dataset.shape = mark.shape ?? "rect"
  frame.style.left = `${String(mark.x * 100)}%`
  frame.style.top = `${String(mark.y * 100)}%`
  frame.style.width = `${String(mark.w * 100)}%`
  frame.style.height = `${String(mark.h * 100)}%`
  const badge = document.createElement("span")
  badge.className = "frame-num"
  badge.textContent = String(mark.n)
  frame.append(badge)
  return frame
}

const previewUrls = {}

function renderStage(sampleKey, state) {
  const section = document.getElementById(`sample-${sampleKey}`)
  if (!(section instanceof HTMLElement)) throw new Error(`hiányzó minta: ${sampleKey}`)
  const stage = section.querySelector(`[data-stage="${sampleKey}"]`)
  const meta = section.querySelector(`[data-meta="${sampleKey}"]`)
  if (!(stage instanceof HTMLElement) || !(meta instanceof HTMLElement)) throw new Error(`hiányzó felület: ${sampleKey}`)
  stage.innerHTML = ""

  if (sampleKey === "picture") {
    const img = document.createElement("img")
    img.src = previewUrls.picture
    img.alt = "Előtte kép"
    stage.append(img)
    for (const mark of state.markers) {
      if (mark.w > 0 && mark.h > 0) stage.append(frameElement(mark))
    }
    meta.textContent = `Oldal: a | Szélesség: 390 px`
    return
  }

  if (sampleKey === "text") {
    const before = state.before?.text ?? ""
    const after = state.after?.text ?? ""
    stage.append(renderTextLine("Előtte", "before", before, state.markers))
    stage.append(renderTextLine("Utána", "after", after, state.markers))
    meta.textContent = `Idézetek kiemelve a szövegen`
    return
  }

  if (sampleKey === "video") {
    const box = document.createElement("div")
    box.className = "stage-video"
    const label = document.createElement("span")
    label.textContent = "felvetel.mp4"
    const time = document.createElement("span")
    time.textContent = "0:02"
    box.append(label, time)
    stage.append(box)
    for (const mark of state.markers) {
      if (mark.w > 0 && mark.h > 0) stage.append(frameElement(mark))
    }
    meta.textContent = `Időpont: 2 mp`
    return
  }

  if (sampleKey === "batch") {
    const img = document.createElement("img")
    img.src = previewUrls.batch
    img.alt = "Sorozat kép"
    stage.append(img)
    for (const mark of state.markers) {
      if (mark.w > 0 && mark.h > 0) stage.append(frameElement(mark))
    }
    meta.textContent = `Képkocka: f1 (Kosár)`
    return
  }

  const ownHtml = state.markers.find((mark) => mark.author === "user" && mark.picture !== undefined)
  const preview = ownHtml ?? state.markers.find((mark) => mark.picture !== undefined)
  if (preview !== undefined && preview.picture !== undefined) {
    const img = document.createElement("img")
    img.src = preview.picture.src
    img.alt = "HTML kijelölés"
    stage.append(img)
  }
  for (const mark of state.markers) {
    if (mark.w > 0 && mark.h > 0) stage.append(frameElement(mark))
  }
  meta.textContent = `Horgony: #row-apron | Oldal: after/details.html`
}

function renderTextLine(label, side, text, markers) {
  const line = document.createElement("p")
  const prefix = document.createElement("strong")
  prefix.textContent = `${label}: `
  line.append(prefix)
  const matching = markers
    .filter((mark) => mark.passage !== undefined && mark.passage.side === side)
    .sort((left, right) => left.passage.start - right.passage.start)
  let cursor = 0
  for (const mark of matching) {
    const { start, end } = mark.passage
    if (start > cursor) line.append(document.createTextNode(text.slice(cursor, start)))
    const highlighted = document.createElement("mark")
    highlighted.dataset.markHighlight = mark.id
    highlighted.dataset.author = mark.author
    highlighted.textContent = text.slice(start, end)
    line.append(highlighted)
    cursor = end
  }
  if (cursor < text.length) line.append(document.createTextNode(text.slice(cursor)))
  return line
}

function renderList(sampleKey, reviewId, state) {
  const section = document.getElementById(`sample-${sampleKey}`)
  if (!(section instanceof HTMLElement)) throw new Error(`hiányzó minta: ${sampleKey}`)
  const list = section.querySelector(`[data-list="${sampleKey}"]`)
  if (!(list instanceof HTMLElement)) throw new Error(`hiányzó lista: ${sampleKey}`)
  list.innerHTML = ""
  const kind = state.kind

  for (const mark of state.markers) {
    const row = document.createElement("div")
    row.className = "mark-row"
    row.dataset.markRow = mark.id
    row.dataset.author = mark.author

    const head = document.createElement("div")
    head.className = "mark-head"
    const who = document.createElement("span")
    who.textContent = `#${String(mark.n)} ${mark.author === "agent" ? "Agent" : "Saját"}`
    const info = document.createElement("span")
    info.textContent = mark.author === "agent" ? "csak olvasható" : "szerkeszthető"
    head.append(who, info)
    row.append(head)

    if (mark.author === "agent") {
      const noteText = document.createElement("p")
      noteText.className = "mark-note-text"
      noteText.textContent = mark.note
      row.append(noteText)
      list.append(row)
      continue
    }

    const controls = document.createElement("div")
    controls.className = "controls"

    const noteInput = document.createElement("input")
    noteInput.type = "text"
    noteInput.value = mark.note
    noteInput.dataset.field = "note"
    noteInput.setAttribute("aria-label", `${sampleKey} megjegyzés`)
    controls.append(noteInput)

    let colorSelect
    if (supportsColor(kind, mark)) {
      colorSelect = document.createElement("select")
      colorSelect.dataset.field = "color"
      colorSelect.setAttribute("aria-label", `${sampleKey} szín`)
      for (const color of colors) {
        const option = document.createElement("option")
        option.value = color
        option.textContent = color
        option.selected = mark.color === color
        colorSelect.append(option)
      }
      controls.append(colorSelect)
    }

    let shapeSelect
    if (supportsShape(kind, mark)) {
      shapeSelect = document.createElement("select")
      shapeSelect.dataset.field = "shape"
      shapeSelect.setAttribute("aria-label", `${sampleKey} alak`)
      for (const shape of shapes) {
        const option = document.createElement("option")
        option.value = shape
        option.textContent = shape
        option.selected = mark.shape === shape
        shapeSelect.append(option)
      }
      controls.append(shapeSelect)
    }

    const saveButton = document.createElement("button")
    saveButton.type = "button"
    saveButton.textContent = "Mentés"
    saveButton.dataset.action = "save"
    saveButton.addEventListener("click", async () => {
      document.body.dataset.busy = "saving"
      const payload = {
        note: noteInput.value,
        ...(colorSelect === undefined ? {} : { color: colorSelect.value }),
        ...(shapeSelect === undefined ? {} : { shape: shapeSelect.value }),
      }
      await requestJson(`/api/reviews/${reviewId}/markers/${mark.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
      await refreshSample(sampleKey, reviewId)
      document.body.dataset.busy = "idle"
    })
    controls.append(saveButton)

    const deleteButton = document.createElement("button")
    deleteButton.type = "button"
    deleteButton.textContent = "Törlés"
    deleteButton.dataset.action = "delete"
    deleteButton.addEventListener("click", async () => {
      document.body.dataset.busy = "deleting"
      await requestJson(`/api/reviews/${reviewId}/markers/${mark.id}`, {
        method: "DELETE",
        headers: { "content-type": "application/json" },
      })
      await refreshSample(sampleKey, reviewId)
      document.body.dataset.busy = "idle"
    })
    controls.append(deleteButton)

    row.append(controls)
    list.append(row)
  }
}

async function refreshSample(sampleKey, reviewId) {
  const state = await requestJson(`/fixture/state/${reviewId}`)
  const section = document.getElementById(`sample-${sampleKey}`)
  if (!(section instanceof HTMLElement)) throw new Error(`hiányzó minta: ${sampleKey}`)
  section.dataset.reviewId = reviewId
  section.dataset.state = JSON.stringify(state)
  renderStage(sampleKey, state)
  renderList(sampleKey, reviewId, state)
}

async function setupSamples() {
  const picA = await pictureBytes(390, 120, "#e2e8f0", "#2563eb")
  const picB = await pictureBytes(390, 120, "#f1f5f9", "#16a34a")
  const agentCrop = await pictureBytes(117, 48, "#dbeafe", "#1d4ed8")
  const batchImg = await pictureBytes(390, 120, "#fef3c7", "#d97706")
  const htmlSel = await pictureBytes(120, 80, "#ede9fe", "#7c3aed")
  const htmlMarkup = encoder.encode('<button id="row-apron">Kosár</button>')

  const baseMeta = { sessionId: "mark-storage-session", issueKey: "SHOP-30", page: "Kosár", tags: ["marks"] }

  const pictureId = await uploadItem({
    ...baseMeta,
    title: "Képpár",
    question: "A keret a helyén marad?",
    kind: "before-after",
    sides: [
      { id: "a", label: "Előtte", images: [{ path: "elotte.png", width: 390, commit: "c1" }] },
      { id: "b", label: "Utána", images: [{ path: "utana.png", width: 390, commit: "c2" }] },
    ],
    markers: [{
      n: 1, author: "agent", sideId: "a", width: 390, x: 0.55, y: 0.15, w: 0.3, h: 0.5,
      color: "blue", shape: "rect", note: "Az agent képjelölése.",
    }],
  }, [
    { name: "elotte.png", bytes: picA },
    { name: "utana.png", bytes: picB },
    { name: "agent-crop.png", bytes: agentCrop },
  ])
  await requestJson(`/api/reviews/${pictureId}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "before-after", author: "user", sideId: "a", width: 390,
      x: 0.1, y: 0.2, w: 0.3, h: 0.4, color: "red", shape: "rect", note: "Eredeti képjegyzet.",
    }),
  })

  const textId = await uploadItem({
    ...baseMeta,
    title: "Szöveg",
    question: "Megfelelő a szöveg?",
    kind: "text",
    before: { label: "Előtte", text: "A Kosár üres jelenleg." },
    after: { label: "Utána", text: "Tovább a pénztárhoz." },
    markers: [{
      n: 1, author: "agent", x: 0, y: 0, w: 0, h: 0,
      passage: { side: "after", start: 0, end: 6, quote: "Tovább" },
      note: "Az agent szövegjelölése.",
    }],
  })
  await requestJson(`/api/reviews/${textId}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "text", author: "user", x: 0, y: 0, w: 0, h: 0,
      passage: { side: "before", start: 2, end: 7, quote: "Kosár" },
      note: "Eredeti szövegjegyzet.",
    }),
  })

  const videoId = await uploadItem({
    ...baseMeta,
    title: "Videó",
    question: "Látszik a gomb 2 mp-nél?",
    kind: "video",
    src: "felvetel.mp4",
    markers: [{
      n: 1, author: "agent", time: 2, x: 0.55, y: 0.25, w: 0.3, h: 0.4,
      color: "blue", shape: "rect", note: "Az agent videójelölése.",
    }],
  }, undefined, {
    name: "felvetel.mp4",
    blob: new Blob(["video-fixture"], { type: "video/mp4" }),
  })
  await requestJson(`/api/reviews/${videoId}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "video", author: "user", time: 2,
      x: 0.15, y: 0.2, w: 0.35, h: 0.45, color: "green", shape: "ellipse", note: "Eredeti videójegyzet.",
    }),
  })

  const batchId = await uploadItem({
    ...baseMeta,
    title: "Sorozat",
    question: "Rendben van a kártya?",
    kind: "batch",
    frames: [{ id: "f1", page: "Kosár", image: { path: "sorozat-1.png", width: 390, commit: "c1" } }],
    markers: [{
      n: 1, author: "agent", frameId: "f1", x: 0.55, y: 0.2, w: 0.3, h: 0.45,
      color: "purple", shape: "rect", note: "Az agent sorozatjelölése.",
    }],
  }, [{ name: "sorozat-1.png", bytes: batchImg }])
  await requestJson(`/api/reviews/${batchId}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "batch", author: "user", frameId: "f1",
      x: 0.1, y: 0.25, w: 0.35, h: 0.4, color: "yellow", shape: "rect", note: "Eredeti sorozatjegyzet.",
    }),
  })

  const htmlId = await uploadItem({
    ...baseMeta,
    title: "HTML",
    question: "Jó a gomb helye?",
    kind: "html",
    html: {
      flavor: "prototype",
      widths: [390],
      states: [
        { folder: "before", entry: "cart.html", label: "Előtte" },
        { folder: "after", entry: "cart.html", label: "Utána" },
      ],
    },
    markers: [{
      n: 1, author: "agent", sideId: "a", width: 390, htmlPage: "before/cart.html",
      anchor: { selector: "#row-apron", text: "Kosár" },
      x: 0.55, y: 0.2, w: 0.3, h: 0.4, color: "red", note: "Az agent HTML-jelölése.",
    }],
  }, [
    { name: "before/cart.html", bytes: htmlMarkup },
    { name: "after/cart.html", bytes: htmlMarkup },
    { name: "after/details.html", bytes: htmlMarkup },
  ])
  await requestJson(`/api/reviews/${htmlId}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "html", author: "user", sideId: "b", width: 390, htmlPage: "after/details.html",
      anchor: { selector: "#row-apron", text: "Kosár" },
      x: 0.1, y: 0.2, w: 0.3, h: 0.4, color: "blue", note: "Itt nézd a gombot.",
      picture: { x: 0.1, y: 0.2, w: 0.3, h: 0.4, width: 120, height: 80, src: toDataUrl(htmlSel) },
    }),
  })

  return { picture: pictureId, text: textId, video: videoId, batch: batchId, html: htmlId }
}

window.restoreEditedOwnMarks = async () => {
  const raw = sessionStorage.getItem(storageKey)
  if (raw === null) throw new Error("nincsenek tárolt tételek")
  const ids = JSON.parse(raw)
  const htmlSel = await pictureBytes(120, 80, "#ede9fe", "#7c3aed")
  await requestJson(`/api/reviews/${ids.picture}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "before-after", author: "user", sideId: "a", width: 390,
      x: 0.1, y: 0.2, w: 0.3, h: 0.4, color: "red", shape: "rect", note: "Javított jegyzet.",
    }),
  })
  await requestJson(`/api/reviews/${ids.text}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "text", author: "user", x: 0, y: 0, w: 0, h: 0,
      passage: { side: "before", start: 2, end: 7, quote: "Kosár" },
      note: "Javított szövegjegyzet.",
    }),
  })
  await requestJson(`/api/reviews/${ids.video}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "video", author: "user", time: 2,
      x: 0.15, y: 0.2, w: 0.35, h: 0.45, color: "green", shape: "ellipse", note: "Javított videójegyzet.",
    }),
  })
  await requestJson(`/api/reviews/${ids.batch}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "batch", author: "user", frameId: "f1",
      x: 0.1, y: 0.25, w: 0.35, h: 0.4, color: "yellow", shape: "rect", note: "Javított sorozatjegyzet.",
    }),
  })
  await requestJson(`/api/reviews/${ids.html}/markers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      kind: "html", author: "user", sideId: "b", width: 390, htmlPage: "after/details.html",
      anchor: { selector: "#row-apron", text: "Kosár" },
      x: 0.1, y: 0.2, w: 0.3, h: 0.4, color: "purple", note: "Módosított HTML jegyzet.",
      picture: { x: 0.1, y: 0.2, w: 0.3, h: 0.4, width: 120, height: 80, src: toDataUrl(htmlSel) },
    }),
  })
  await Promise.all(Object.entries(ids).map(([sampleKey, reviewId]) => refreshSample(sampleKey, reviewId)))
}

const restoreButton = document.getElementById("restore-edited")
if (restoreButton instanceof HTMLButtonElement) {
  restoreButton.addEventListener("click", async () => {
    document.body.dataset.busy = "restoring"
    await restoreEditedOwnMarks()
    document.body.dataset.busy = "idle"
  })
}

async function run() {
  document.body.dataset.run = "loading"
  document.body.dataset.busy = "idle"
  previewUrls.picture = toDataUrl(await pictureBytes(390, 120, "#e2e8f0", "#2563eb"))
  previewUrls.batch = toDataUrl(await pictureBytes(390, 120, "#fef3c7", "#d97706"))
  const saved = sessionStorage.getItem(storageKey)
  const ids = saved === null ? await setupSamples() : JSON.parse(saved)
  if (saved === null) sessionStorage.setItem(storageKey, JSON.stringify(ids))
  await Promise.all(Object.entries(ids).map(([sampleKey, reviewId]) => refreshSample(sampleKey, reviewId)))
  document.body.dataset.run = "ready"
}

run().catch((error) => {
  document.body.dataset.run = `error: ${String(error)}`
})
