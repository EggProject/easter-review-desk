const question = "A gomb a kártyán belül marad 1280 képponton?"
const note = "Tedd beljebb a gombot 1280-on."
const summary = "a gomb 1280-on a kártyán belül van"
const firstCommits = { elotte: "a1b2c3d", utana: "e4f5a6b" }

const sides = [
  { id: "a", label: "Előtte", path: "elotte.png", width: 320, commit: firstCommits.elotte },
  { id: "b", label: "Utána", path: "utana.png", width: 1280, commit: firstCommits.utana },
]

const meta = {
  sessionId: "review-session",
  title: "Termékkártya",
  question,
  kind: "before-after",
  issueKey: "SHOP-101",
  page: "Termékkártya",
  tags: ["layout"],
  sides: sides.map(({ id, label, path, width, commit }) => ({ id, label, images: [{ path, width, commit }] })),
}

function element(id) {
  const found = document.getElementById(id)
  if (!(found instanceof HTMLElement)) throw new Error(`hiányzó elem: ${id}`)
  return found
}

function field(value, name) {
  if (typeof value !== "object" || value === null) throw new Error(`nem objektum: ${name}`)
  const found = Object.entries(value).find(([key]) => key === name)
  if (found === undefined) throw new Error(`hiányzó mező: ${name}`)
  return found[1]
}

function stringField(value, name) {
  const found = field(value, name)
  if (typeof found !== "string") throw new Error(`nem szöveg: ${name}`)
  return found
}

function numberField(value, name) {
  const found = field(value, name)
  if (typeof found !== "number") throw new Error(`nem szám: ${name}`)
  return found
}

function arrayField(value, name) {
  const found = field(value, name)
  if (!Array.isArray(found)) throw new Error(`nem lista: ${name}`)
  return found
}

async function getJson(path) {
  const response = await fetch(path)
  const value = await response.json()
  if (!response.ok) throw new Error(`sikertelen olvasás: ${path} (${String(response.status)})`)
  return value
}

async function postJson(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
  const value = await response.json()
  if (response.status !== 200) throw new Error(`sikertelen kérés: ${path} (${String(response.status)}) ${JSON.stringify(value)}`)
  return { status: response.status, value }
}

async function picture(width, height, fill) {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("nincs rajzfelület")
  context.fillStyle = fill
  context.fillRect(0, 0, width, height)
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result === null) reject(new Error("nem készült kép"))
      else resolve(result)
    }, "image/png")
  })
  return new Uint8Array(await blob.arrayBuffer())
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

const encoder = new TextEncoder()

function localHeader(name, bytes, checksum) {
  const nameBytes = encoder.encode(name)
  const header = new Uint8Array(30 + nameBytes.length)
  const view = new DataView(header.buffer)
  view.setUint32(0, 0x04034b50, true)
  view.setUint16(4, 20, true)
  view.setUint16(8, 0, true)
  view.setUint16(10, 0, true)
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
  view.setUint16(10, 0, true)
  view.setUint16(12, 0, true)
  view.setUint16(14, 0x21, true)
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
  const total = all.reduce((size, part) => size + part.length, 0)
  const archive = new Uint8Array(total)
  let position = 0
  for (const part of all) {
    archive.set(part, position)
    position += part.length
  }
  return archive
}

async function upload(metaValue, pictures) {
  const body = new FormData()
  body.set("meta", JSON.stringify(metaValue))
  body.append("file", new Blob([zipArchive(Object.entries(pictures).map(([path, bytes]) => ({ name: path, bytes })))], {
    type: "application/zip",
  }), "csomag.zip")
  const response = await fetch("/api/reviews/", { method: "POST", headers: { "X-Review-Desk": "1" }, body })
  const value = await response.json()
  if (response.status !== 200) throw new Error(`sikertelen feltöltés (${String(response.status)}) ${JSON.stringify(value)}`)
  return value
}

function optionalString(value, name) {
  if (typeof value !== "object" || value === null) throw new Error(`nem objektum: ${name}`)
  const found = Object.entries(value).find(([key]) => key === name)?.[1]
  return typeof found === "string" ? found : undefined
}

function roundFacts(state, n) {
  const round = arrayField(state, "rounds").find((entry) => numberField(entry, "n") === n)
  if (round === undefined) throw new Error(`hiányzó kör: ${String(n)}`)
  const images = arrayField(round, "sides").flatMap((side) => arrayField(side, "images").map((image) => ({
    side: stringField(side, "id"),
    label: stringField(side, "label"),
    path: stringField(image, "path"),
    width: numberField(image, "width"),
    commit: stringField(image, "commit"),
  })))
  const media = arrayField(field(round, "media"), "files").map((file) => ({
    path: stringField(file, "path"),
    hash: stringField(file, "hash"),
  })).sort((left, right) => left.path.localeCompare(right.path))
  return {
    n: numberField(round, "n"),
    question: stringField(round, "question"),
    decisionId: optionalString(round, "decisionId"),
    note: optionalString(round, "note"),
    outcome: optionalString(round, "outcome"),
    images,
    media,
  }
}

function sameMedia(before, after) {
  return JSON.stringify(before.media) === JSON.stringify(after.media)
}

function freshMedia(second, before) {
  return second.media.every((file) => before.media.find((older) => older.path === file.path)?.hash !== file.hash)
}

async function run() {
  const firstPictures = {
    "elotte.png": await picture(400, 240, "#0d9488"),
    "utana.png": await picture(1280, 240, "#7c3aed"),
  }
  const first = await upload(meta, firstPictures)
  const reviewId = stringField(first, "reviewId")
  const warnings = arrayField(first, "warnings")
  const firstState = await getJson(`/fixture/state/${reviewId}`)
  const storedQuestion = stringField(firstState, "question")
  element("upload-request").textContent = "200"
  element("upload-id").textContent = reviewId
  element("upload-question").textContent = storedQuestion
  element("upload-warning").textContent = warnings.length === 0 ? "nincs figyelmeztetés" : String(warnings[0])
  element("step-upload").dataset.result = JSON.stringify({
    request: 200,
    reviewId,
    round: numberField(first, "round"),
    warnings,
    question: storedQuestion,
  })

  const decided = await postJson(`/api/reviews/${reviewId}/decisions`, { outcome: "accepted-with-changes", note })
  const decisionId = stringField(decided.value, "id")
  const afterDecision = await getJson(`/fixture/state/${reviewId}`)
  const roundOneBefore = roundFacts(afterDecision, 1)
  const decisionStatus = stringField(afterDecision, "status")
  element("decision-request").textContent = String(decided.status)
  element("decision-id").textContent = decisionId
  element("decision-status").textContent = decisionStatus
  element("decision-note").textContent = roundOneBefore.note ?? "nincs"
  element("step-decision").dataset.result = JSON.stringify({
    request: decided.status,
    decisionId,
    status: decisionStatus,
    note: roundOneBefore.note,
    roundOne: roundOneBefore,
  })

  const secondPictures = {
    "elotte.png": await picture(400, 240, "#f59e0b"),
    "utana.png": await picture(1280, 240, "#2563eb"),
  }
  const second = await upload({ ...meta, reviewId, summary }, secondPictures)
  const corrected = await getJson(`/fixture/state/${reviewId}`)
  const roundOneAfter = roundFacts(corrected, 1)
  const roundTwo = roundFacts(corrected, 2)
  const stateStatus = stringField(corrected, "status")
  const rounds = arrayField(corrected, "rounds").map((entry) => ({
    n: numberField(entry, "n"),
    summary: stringField(entry, "summary"),
  }))
  const correctedSummary = stringField(second, "summary")

  element("correction-request").textContent = "200"
  element("correction-round").textContent = String(numberField(second, "round"))
  element("correction-summary").textContent = correctedSummary
  element("step-correction").dataset.result = JSON.stringify({
    request: 200,
    reviewId: stringField(second, "reviewId"),
    round: numberField(second, "round"),
    summary: correctedSummary,
    id: stringField(corrected, "id"),
    status: stateStatus,
    rounds,
    before: roundOneBefore,
    after: roundOneAfter,
    second: roundTwo,
  })

  const retained = sameMedia(roundOneBefore, roundOneAfter)
  const fresh = freshMedia(roundTwo, roundOneBefore)
  element("state-id").textContent = stringField(corrected, "id")
  element("state-rounds").textContent = String(rounds.length)
  element("state-status").textContent = stateStatus
  element("state-round-one-decision").textContent = roundOneAfter.decisionId ?? "nincs"
  element("state-round-one-note").textContent = roundOneAfter.note ?? "nincs"
  element("state-media-retained").textContent = retained ? "igen" : "nem"
  element("state-media-fresh").textContent = fresh ? "igen" : "nem"
  element("step-state").dataset.result = JSON.stringify({ retained, fresh })
}

run().then(
  () => {
    document.body.dataset.run = "done"
  },
  (error) => {
    document.body.dataset.run = `error: ${String(error)}`
  },
)
