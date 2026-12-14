import { mkdir, symlink, writeFile } from "node:fs/promises"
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

export default defineConfig({
  root: ${JSON.stringify(root)},
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": ${JSON.stringify(webSrc)},
    },
  },
})
`
}

function mainTsx(): string {
  return `import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { ThemeProvider } from "@/components/theme-provider"
import "./fixture.css"
import { FixtureRoot } from "./fixture-app"

const rootElement = document.getElementById("root")
if (!rootElement) throw new Error("Missing #root element")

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
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import {
  MarkActionsProvider,
  type MarkActions,
} from "@/components/review/marks/mark-actions"
import { ScrollArea } from "@/components/ui/scroll-area"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useMinWidth } from "@/hooks/use-min-width"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import type { ImageReview } from "@/lib/image-view"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import type { DeskState, Review, Shot } from "@/lib/types"
import type { Marker, MarkColor, MarkShape } from "@easter-review-desk-mcp/contract/domain/mark"
import { ReviewImageScreen } from "@/screens/review-image"

const DIFFERENCE_REVIEW_ID = "r-difference"
const UPLOAD_PATH = "fixture.png"
const UPLOAD_WIDTH = 390
const UPLOAD_HEIGHT = 120

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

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

function readOptionalString(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) throw new Error("expected an object for " + key)
  const field = value[key]
  if (field === undefined) return undefined
  if (typeof field !== "string") throw new Error("expected a string: " + key)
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

function readState(value: unknown): { id: string; markers: Marker[] } {
  if (!isRecord(value) || !Array.isArray(value.markers)) throw new Error("unexpected fixture state")
  return { id: readString(value, "id"), markers: value.markers.map(readMarker) }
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

async function makeUploadPicture(): Promise<Blob> {
  const canvas = document.createElement("canvas")
  canvas.width = UPLOAD_WIDTH
  canvas.height = UPLOAD_HEIGHT
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("Missing canvas context")
  context.fillStyle = "#e5e7eb"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = "#0d9488"
  context.fillRect(0, 0, canvas.width, 40)
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result === null) reject(new Error("Could not make the picture"))
      else resolve(result)
    }, "image/png")
  })
}

function uploadMarker(marker: Marker) {
  return {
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
  body.append("file", await makeUploadPicture(), UPLOAD_PATH)
  const uploaded = readUpload(
    await requestJson("/api/reviews/", {
      method: "POST",
      headers: { "X-Review-Desk": "1" },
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
  const wide = useMinWidth(900)
  const search = window.location.search
  const reviewId = new URLSearchParams(search).get("review")
  const baseRaw = state.reviews.find((candidate) => candidate.id === reviewId)
  const baseReview = isImageReview(baseRaw) ? baseRaw : undefined
  const [serverReview, setServerReview] = useState<ImageReview>()
  const [failure, setFailure] = useState<string>()
  const [ready, setReady] = useState(false)

  const refresh = useCallback(async (id: string) => {
    const next = readState(
      await requestJson("/fixture/state/" + encodeURIComponent(id))
    )
    setServerReview((current) => current && { ...current, id: next.id, markers: next.markers })
  }, [])

  useEffect(() => {
    if (baseReview === undefined) return
    if (baseReview.id === DIFFERENCE_REVIEW_ID) {
      setReady(true)
      return
    }
    let active = true
    async function load() {
      const created = await createServerReview(baseReview)
      if (!active) return
      setServerReview({ ...baseReview, id: created.reviewId, markers: created.markers })
      setReady(true)
    }
    void load().catch((error: unknown) => {
      if (active) setFailure(error instanceof Error ? error.message : String(error))
    })
    return () => {
      active = false
    }
  }, [baseReview])

  function reportFailure(error: unknown) {
    setFailure(error instanceof Error ? error.message : String(error))
  }

  const actions: MarkActions = {
    updateMark(id, markerId, change) {
      void (async () => {
        try {
          await requestJson(
            "/api/reviews/" + encodeURIComponent(id) + "/markers/" + encodeURIComponent(markerId),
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
    deleteMark(id, markerId) {
      void (async () => {
        try {
          await requestJson(
            "/api/reviews/" + encodeURIComponent(id) + "/markers/" + encodeURIComponent(markerId),
            {
              method: "DELETE",
              headers: { "content-type": "application/json" },
            }
          )
          await refresh(id)
        } catch (error) {
          reportFailure(error)
        }
      })()
    },
  }

  if (failure !== undefined) {
    return (
      <p role="alert" data-testid="fixture-error">
        {failure}
      </p>
    )
  }
  const review = serverReview ?? (baseReview?.id === DIFFERENCE_REVIEW_ID ? baseReview : undefined)
  return (
    <div
      data-testid="image-pair-fixture"
      data-ready={ready && review !== undefined ? "true" : "false"}
      data-review-id={review?.id ?? ""}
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
  const [initialState, setInitialState] = useState<DeskState>()
  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      const withDifference = {
        ...snapshot,
        reviews: [...snapshot.reviews, makeDifferenceReview()],
      }
      setInitialState(deskStateFromSnapshot(withDifference, search))
    })
  }, [])
  if (!initialState) return null
  return (
    <DeskProvider initialState={initialState}>
      <TooltipProvider>
        <LeaveGuardProvider>
          <ScrollArea className="h-dvh">
            <FixtureReview />
          </ScrollArea>
        </LeaveGuardProvider>
      </TooltipProvider>
    </DeskProvider>
  )
}
`
}

export async function writeFixtureProject(
  tmpRoot: string,
  webFolder: string
): Promise<string> {
  const webSrc = join(webFolder, "src")
  const outDir = join(tmpRoot, "dist")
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
