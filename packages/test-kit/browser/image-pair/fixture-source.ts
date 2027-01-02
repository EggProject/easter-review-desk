import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { reviewsRoutes, uploadHeader } from "@easter-review-desk/http-contract/reviews/group"
import { mkdir, symlink, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { join } from "node:path"

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk Image Pair Fixture</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/main.tsx"></script>
  </body>
</html>
`
}

function fixtureCss(webSrc: string): string {
  return `@import "${join(webSrc, "index.css")}";
@source "${webSrc}";
`
}

function viteConfig(root: string, webSrc: string): string {
  return `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  root: ${JSON.stringify(root)},
  resolve: {
    alias: {
      "@": ${JSON.stringify(webSrc)},
    },
  },
}))
`
}

function mainTsx(): string {
  return `import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { ThemeProvider } from "@/components/theme-provider"
import "./fixture.css"
import { FixtureRoot } from "./fixture-app"

const rootElement = document.getElementById("root")
if (!rootElement) throw new Error("Missing #root element")

await createTranslations()
createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <FixtureRoot />
    </ThemeProvider>
  </StrictMode>
)
`
}

function fixtureAppTsx(): string {
  return `import { useCallback, useEffect, useState } from "react"
import { isRecord } from ${JSON.stringify(fileURLToPath(import.meta.resolve("@easter-review-desk/browser-harness/guards")))}
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import {
  MarkActionsProvider,
  type MarkActions,
} from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useWideLayout } from "@easter-review-desk/review-state/hooks/use-min-width"
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import type { ImageReview } from "@easter-review-desk/review-state/lib/image-view"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { Review, Shot } from "@easter-review-desk/review-state/lib/types"
import type { Marker, MarkColor, MarkShape } from "@easter-review-desk/domain-schemas/mark"
import { ReviewImageScreen } from "@/screens/review-image"

const markerPath = ${JSON.stringify(reviewsRoutes.marker)}
const DIFFERENCE_REVIEW_ID = "r-difference"
const MEASURED_MISMATCH_REVIEW_ID = "r-measured-mismatch"
const UPLOAD_PATH = "fixture.png"
const UPLOAD_WIDTH = 390
const UPLOAD_HEIGHT = 120

function readString(value: unknown, key: string): string {
  if (!isRecord(value)) throw new Error("expected an object for " + key)
  const field = value[key]
  if (typeof field !== "string") throw new Error("expected a string: " + key)
  return field
}

function readNumber(value: unknown, key: string): number {
  if (!isRecord(value)) throw new Error("expected an object for " + key)
  const field = value[key]
  if (typeof field !== "number") throw new Error("expected a number: " + key)
  return field
}

function readColor(value: Record<string, unknown>): MarkColor | undefined {
  const field = value.color
  if (field === undefined) return undefined
  if (field === "red" || field === "blue" || field === "green" || field === "yellow" || field === "purple") return field
  throw new Error("invalid mark color")
}

function readShape(value: Record<string, unknown>): MarkShape | undefined {
  const field = value.shape
  if (field === undefined) return undefined
  if (field === "rect" || field === "ellipse") return field
  throw new Error("invalid mark shape")
}

function readSideId(value: Record<string, unknown>): "a" | "b" | undefined {
  const field = value.sideId
  if (field === undefined) return undefined
  if (field === "a" || field === "b") return field
  throw new Error("invalid side")
}

function readMarker(value: unknown): Marker {
  if (!isRecord(value)) throw new Error("expected a marker object")
  const author = value.author
  if (author !== "agent" && author !== "user") throw new Error("invalid mark author")
  const color = readColor(value)
  const shape = readShape(value)
  const sideId = readSideId(value)
  const width = value.width
  if (width !== undefined && typeof width !== "number") throw new Error("invalid mark width")
  return {
    id: readString(value, "id"),
    n: readNumber(value, "n"),
    author,
    x: readNumber(value, "x"),
    y: readNumber(value, "y"),
    w: readNumber(value, "w"),
    h: readNumber(value, "h"),
    note: readString(value, "note"),
    ...(color === undefined ? {} : { color }),
    ...(shape === undefined ? {} : { shape }),
    ...(sideId === undefined ? {} : { sideId }),
    ...(width === undefined ? {} : { width }),
  }
}

interface StoredMediaFile {
  readonly path: string
  readonly name: string
}

interface StoredMediaPicture {
  readonly path: string
  readonly measuredWidth: number
  readonly height: number
}

function readMediaFile(value: unknown): StoredMediaFile {
  return {
    path: readString(value, "path"),
    name: readString(value, "name"),
  }
}

function readMediaPicture(value: unknown): StoredMediaPicture {
  return {
    path: readString(value, "path"),
    measuredWidth: readNumber(value, "measuredWidth"),
    height: readNumber(value, "height"),
  }
}

function readState(value: unknown): {
  id: string
  markers: Marker[]
  media?: { files: StoredMediaFile[]; pictures: StoredMediaPicture[] }
} {
  if (!isRecord(value) || !Array.isArray(value.markers)) throw new Error("unexpected fixture state")
  const media = value.media
  if (media === undefined) {
    return { id: readString(value, "id"), markers: value.markers.map(readMarker) }
  }
  if (!isRecord(media) || !Array.isArray(media.files) || !Array.isArray(media.pictures)) {
    throw new Error("unexpected fixture media")
  }
  return {
    id: readString(value, "id"),
    markers: value.markers.map(readMarker),
    media: {
      files: media.files.map(readMediaFile),
      pictures: media.pictures.map(readMediaPicture),
    },
  }
}

function readUpload(value: unknown): { reviewId: string } {
  return { reviewId: readString(value, "reviewId") }
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init)
  const value: unknown = await response.json()
  if (!response.ok) {
    throw new Error("Request failed: " + path + (" (" + String(response.status) + ") ") + JSON.stringify(value))
  }
  return value
}

function isImageReview(review: Review | undefined): review is ImageReview {
  if (review === undefined) return false
  return review.kind === "before-after" || review.kind === "spec-vs-result" || review.kind === "reference-vs-ours" || review.kind === "single"
}

function pictureShot(id: string, white: boolean): Shot {
  const canvas = document.createElement("canvas")
  canvas.width = 390
  canvas.height = 390
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("Missing canvas context")
  context.fillStyle = "#000000"
  context.fillRect(0, 0, canvas.width, canvas.height)
  if (white) {
    context.fillStyle = "#ffffff"
    context.fillRect(8, 8, 24, 24)
  }
  return {
    id,
    src: canvas.toDataURL("image/png"),
    width: 390,
    measuredWidth: 390,
    height: 390,
    capturedAt: "2026-01-01T00:00:00.000Z",
    commit: "fixture",
  }
}

function makeDifferenceReview(): ImageReview {
  return {
    id: DIFFERENCE_REVIEW_ID,
    kind: "before-after",
    title: "Fekete és fehér tesztpár",
    question: "Egyezik a fekete és a világos tesztpont?",
    issueKey: "SHOP-46",
    sessionId: "s-46",
    page: "Képpár",
    tags: ["fixture"],
    status: "waiting-user",
    createdAt: "2026-01-01T00:00:00.000Z",
    rounds: [],
    options: [],
    markers: [],
    comments: [],
    sides: [
      { id: "a", label: "Előtte", shots: [pictureShot("r-difference-a-390", false)] },
      { id: "b", label: "Utána", shots: [pictureShot("r-difference-b-390", true)] },
    ],
  }
}

async function makePngPicture(width: number, height: number, accent: string): Promise<Blob> {
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("Missing canvas context")
  context.fillStyle = "#e5e7eb"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = accent
  context.fillRect(0, 0, canvas.width, 40)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result === null) reject(new Error("Could not make the picture"))
      else resolve(result)
    }, "image/png")
  })
}

async function makePngBytes(width: number, height: number, accent: string): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await makePngPicture(width, height, accent)
  return new Uint8Array(await blob.arrayBuffer())
}

const zipEncoder = new TextEncoder()
const zipCrcTable = Array.from({ length: 256 }, (_, index) => {
  let code = index
  for (let bit = 0; bit < 8; bit += 1) {
    code = (code & 1) === 1 ? 0xedb88320 ^ (code >>> 1) : code >>> 1
  }
  return code >>> 0
})

function zipCrc32(bytes: Uint8Array): number {
  let code = 0xffffffff
  for (const byte of bytes) {
    code = (zipCrcTable[(code ^ byte) & 0xff] ?? 0) ^ (code >>> 8)
  }
  return (code ^ 0xffffffff) >>> 0
}

function zipLocalHeader(name: string, bytes: Uint8Array, checksum: number): Uint8Array<ArrayBuffer> {
  const nameBytes = zipEncoder.encode(name)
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

function zipCentralHeader(name: string, bytes: Uint8Array, checksum: number, offset: number): Uint8Array<ArrayBuffer> {
  const nameBytes = zipEncoder.encode(name)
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

function zipArchive(entries: ReadonlyArray<{ name: string; bytes: Uint8Array<ArrayBuffer> }>): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array<ArrayBuffer>[] = []
  const central: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (const { name, bytes } of entries) {
    const checksum = zipCrc32(bytes)
    const local = zipLocalHeader(name, bytes, checksum)
    parts.push(local, bytes)
    central.push(zipCentralHeader(name, bytes, checksum, offset))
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

async function createMeasuredMismatchReview(): Promise<ImageReview> {
  const body = new FormData()
  const specEntries = [
    { path: "plan-390.png", width: 390, commit: "fixture" },
    { path: "plan-1440.png", width: 1440, commit: "fixture" },
  ]
  const resultEntries = [
    { path: "result-400.png", width: 390, commit: "fixture" },
    { path: "result-1440.png", width: 1440, commit: "fixture" },
  ]
  const meta = {
    sessionId: "s-46",
    title: "Valódi 400 px kép 390-nek jelölve",
    question: "A 400 képpontos kép figyelmeztetéssel és eredeti méretben jelenik meg?",
    kind: "spec-vs-result",
    issueKey: "SHOP-46",
    page: "Pénztár",
    tags: ["fixture"],
    sides: [
      { id: "a", label: "Terv", images: specEntries },
      { id: "b", label: "Megvalósítás", images: resultEntries },
    ],
    markers: [],
  }
  const archive = zipArchive([
    { name: "plan-390.png", bytes: await makePngBytes(390, 120, "#0d9488") },
    { name: "plan-1440.png", bytes: await makePngBytes(1440, 120, "#0d9488") },
    { name: "result-400.png", bytes: await makePngBytes(400, 120, "#65a30d") },
    { name: "result-1440.png", bytes: await makePngBytes(1440, 120, "#65a30d") },
  ])
  body.set("meta", JSON.stringify(meta))
  body.append("file", new Blob([archive], { type: "application/zip" }), "mismatch.zip")
  const uploaded = readUpload(
    await requestJson(${JSON.stringify(reviewsRoutes.upload + "/")}, {
      method: "POST",
      headers: ${JSON.stringify({ [uploadHeader.name]: uploadHeader.value })},
      body,
    })
  )
  const state = readState(
    await requestJson("/fixture/state/" + encodeURIComponent(uploaded.reviewId))
  )
  if (!state.media) throw new Error("missing uploaded media metadata")
  const media = state.media
  const shotFromMedia = (id: string, path: string, labelledWidth: number): Shot => {
    const file = media.files.find((entry) => entry.path === path)
    const picture = media.pictures.find((entry) => entry.path === path)
    if (!file || !picture) throw new Error("missing stored file or picture for " + path)
    return {
      id,
      src: ${JSON.stringify(mediaPrefix)} + encodeURIComponent(file.name),
      width: labelledWidth,
      measuredWidth: picture.measuredWidth,
      height: picture.height,
      capturedAt: "2026-01-01T00:00:00.000Z",
      commit: "fixture",
    }
  }
  return {
    id: state.id,
    kind: "spec-vs-result",
    title: meta.title,
    question: meta.question,
    issueKey: meta.issueKey,
    sessionId: meta.sessionId,
    page: meta.page,
    tags: meta.tags,
    status: "waiting-user",
    createdAt: "2026-01-01T00:00:00.000Z",
    rounds: [],
    options: [],
    markers: state.markers,
    comments: [],
    sides: [
      {
        id: "a",
        label: "Terv",
        shots: specEntries.map((entry) =>
          shotFromMedia("a-" + String(entry.width), entry.path, entry.width)
        ),
      },
      {
        id: "b",
        label: "Megvalósítás",
        shots: resultEntries.map((entry) =>
          shotFromMedia("b-" + String(entry.width), entry.path, entry.width)
        ),
      },
    ],
  }
}

function uploadMarker(marker: Marker) {
  return {
    n: marker.n,
    author: marker.author,
    x: marker.x,
    y: marker.y,
    w: marker.w,
    h: marker.h,
    note: marker.note,
    ...(marker.color === undefined ? {} : { color: marker.color }),
    ...(marker.shape === undefined ? {} : { shape: marker.shape }),
    ...(marker.sideId === undefined ? {} : { sideId: marker.sideId }),
    ...(marker.width === undefined ? {} : { width: marker.width }),
  }
}

async function createServerReview(review: ImageReview): Promise<{ reviewId: string; markers: Marker[] }> {
  const body = new FormData()
  const meta = {
    sessionId: review.sessionId,
    title: review.title,
    question: review.question,
    kind: review.kind,
    issueKey: review.issueKey,
    page: review.page,
    tags: review.tags,
    sides: review.sides.map((side) => ({
      id: side.id,
      label: side.label,
      images: [{ path: UPLOAD_PATH, width: UPLOAD_WIDTH, commit: "fixture" }],
    })),
    markers: review.markers.map(uploadMarker),
  }
  body.set("meta", JSON.stringify(meta))
  body.append("file", await makePngPicture(UPLOAD_WIDTH, UPLOAD_HEIGHT, "#0d9488"), UPLOAD_PATH)
  const uploaded = readUpload(
    await requestJson(${JSON.stringify(reviewsRoutes.upload + "/")}, {
      method: "POST",
      headers: ${JSON.stringify({ [uploadHeader.name]: uploadHeader.value })},
      body,
    })
  )
  const state = readState(
    await requestJson("/fixture/state/" + encodeURIComponent(uploaded.reviewId))
  )
  return { reviewId: state.id, markers: state.markers }
}

function FixtureReview() {
  const { state } = useDesk()
  const wide = useWideLayout()
  const activeId = state.screen.name === "review" ? state.screen.reviewId : undefined
  const baseRaw = state.reviews.find((candidate) => candidate.id === activeId)
  const baseReview = isImageReview(baseRaw) ? baseRaw : undefined
  const [markersOverride, setMarkersOverride] = useState<{ id: string; markers: Marker[] }>()
  const [refreshCount, setRefreshCount] = useState(0)
  const [failure, setFailure] = useState<string>()

  const refresh = useCallback(async (id: string) => {
    const next = readState(
      await requestJson("/fixture/state/" + encodeURIComponent(id))
    )
    setMarkersOverride({ id: next.id, markers: next.markers })
    setRefreshCount((count) => count + 1)
  }, [])

  useEffect(() => {
    const onRefresh = () => {
      if (activeId !== undefined) void refresh(activeId)
    }
    window.addEventListener("fixture-refresh", onRefresh)
    return () => {
      window.removeEventListener("fixture-refresh", onRefresh)
    }
  }, [activeId, refresh])

  function reportFailure(error: unknown) {
    setFailure(error instanceof Error ? error.message : String(error))
  }

  const actions: MarkActions = {
    updateMark(id, markerId, change) {
      void (async () => {
        try {
          await requestJson(
            markerPath.replace(":reviewId", encodeURIComponent(id)).replace(":markerId", encodeURIComponent(markerId)),
            {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(change),
            }
          )
          await refresh(id)
        } catch (error) {
          reportFailure(error)
        }
      })()
    },
    deleteMark() {
      throw new Error("The image screen owns mark deletion")
    },
  }

  if (failure !== undefined) {
    return (
      <p role="alert" data-testid="fixture-error">
        {failure}
      </p>
    )
  }
  const review =
    baseReview && markersOverride?.id === baseReview.id
      ? { ...baseReview, markers: markersOverride.markers }
      : baseReview
  return (
    <div
      data-testid="image-pair-fixture"
      data-ready={review !== undefined ? "true" : "false"}
      data-review-id={review?.id ?? ""}
      data-refresh-count={String(refreshCount)}
      className={wide ? "[&>section]:h-dvh!" : "w-full"}
    >
      {review === undefined ? null : (
        <MarkActionsProvider actions={actions}>
          <ReviewImageScreen review={review} />
        </MarkActionsProvider>
      )}
    </div>
  )
}

export function FixtureRoot() {
  const [ready, setReady] = useState(false)
  const [failure, setFailure] = useState<string>()
  useEffect(() => {
    const url = new URL(window.location.href)
    const params = url.searchParams
    const requestedId = params.get("review")
    const onlyImages = params.get("nav") === "images"
    let active = true
    const unsubscribe = readInitialSnapshot((snapshot) => {
      void (async () => {
        try {
          const baseReviews = onlyImages
            ? snapshot.reviews.filter((candidate) => isImageReview(candidate))
            : snapshot.reviews
          let reviews = [...baseReviews, makeDifferenceReview()]
          if (requestedId === MEASURED_MISMATCH_REVIEW_ID) {
            const measured = await createMeasuredMismatchReview()
            reviews.push(measured)
            params.set("review", measured.id)
          } else if (requestedId !== DIFFERENCE_REVIEW_ID && requestedId !== null) {
            const baseReview = reviews.find((candidate) => candidate.id === requestedId)
            if (!isImageReview(baseReview)) {
              if (active) setFailure("Unknown review: " + requestedId)
              return
            }
            const created = await createServerReview(baseReview)
            reviews = reviews.map((candidate) =>
              candidate.id === baseReview.id
                ? { ...baseReview, id: created.reviewId, markers: created.markers }
                : candidate
            )
            params.set("review", created.reviewId)
          }
          if (!active) return
          const response = await fetch(${JSON.stringify(eventsRoutes.stream)}, {
            method: "PUT",
            body: JSON.stringify({ kind: "snapshot", state: { ...snapshot, reviews } }),
          })
          if (!response.ok) throw new Error("Could not publish the fixture snapshot: " + response.status)
          if (!active) return
          window.history.replaceState(window.history.state, "", url)
          setReady(true)
        } catch (error) {
          if (active) setFailure(error instanceof Error ? error.message : String(error))
        }
      })()
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [])
  if (failure !== undefined) {
    return (
      <p role="alert" data-testid="fixture-error">
        {failure}
      </p>
    )
  }
  if (!ready) return null
  return (
    <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch}>
      <TooltipProvider>
        <Toaster>
          <LeaveGuardProvider dialog={LeaveDialog}>
            <ScrollArea className="h-dvh">
              <FixtureReview />
            </ScrollArea>
          </LeaveGuardProvider>
        </Toaster>
      </TooltipProvider>
    </DeskProvider>
  )
}
`
}

export async function writeFixtureProject(
  tmpRoot: string,
  webFolder: string,
  directory: string
): Promise<string> {
  const webSrc = join(webFolder, "src")
  const outDir = join(tmpRoot, directory)
  await mkdir(tmpRoot, { recursive: true })
  await symlink(join(webFolder, "node_modules"), join(tmpRoot, "node_modules"))
  await writeFile(join(tmpRoot, "index.html"), indexHtml(), "utf8")
  await writeFile(join(tmpRoot, "fixture.css"), fixtureCss(webSrc), "utf8")
  await writeFile(
    join(tmpRoot, "vite.config.mts"),
    viteConfig(tmpRoot, webSrc),
    "utf8"
  )
  await writeFile(join(tmpRoot, "main.tsx"), mainTsx(), "utf8")
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureAppTsx(), "utf8")
  return outDir
}
