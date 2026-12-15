import { mkdir, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk Image Variants Fixture</title>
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
  return `import { useEffect, useState } from "react"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import type { DeskState } from "@/lib/types"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import type { Marker } from "@easter-review-desk-mcp/contract/domain/mark"
import { ReviewVariantsScreen } from "@/screens/review-variants"

const UPLOAD_KEY = "image-variants-review-v1"
const PICTURE_PATH = "picture-18.svg"
const PICTURE_WIDTH = 1280
const PICTURE_COMMIT = "a1b2c3d"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function readField(value: unknown, key: string): unknown {
  if (!isRecord(value)) throw new Error("expected an object while reading " + key)
  return value[key]
}

function readString(value: unknown, key: string): string {
  const field = readField(value, key)
  if (typeof field !== "string") throw new Error("expected a string: " + key)
  return field
}

function readNumber(value: unknown, key: string): number {
  const field = readField(value, key)
  if (typeof field !== "number") throw new Error("expected a number: " + key)
  return field
}

function readOptionalString(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) throw new Error("expected an object while reading " + key)
  const field = value[key]
  if (field === undefined) return undefined
  if (typeof field !== "string") throw new Error("expected a string: " + key)
  return field
}

function readColor(value: unknown): Marker["color"] {
  const field = readOptionalString(value, "color")
  if (field === undefined) return undefined
  if (field === "red" || field === "blue" || field === "green" || field === "yellow" || field === "purple") return field
  throw new Error("invalid mark color")
}

function readShape(value: unknown): Marker["shape"] {
  const field = readOptionalString(value, "shape")
  if (field === undefined) return undefined
  if (field === "rect" || field === "ellipse") return field
  throw new Error("invalid mark shape")
}

function readMarker(value: unknown): Marker {
  if (!isRecord(value)) throw new Error("expected a marker object")
  const author = value.author
  if (author !== "agent" && author !== "user") throw new Error("invalid mark author")
  const color = readColor(value)
  const shape = readShape(value)
  const optionId = readOptionalString(value, "optionId")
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
    ...(optionId === undefined ? {} : { optionId }),
  }
}

function readState(value: unknown): { id: string; markers: Marker[] } {
  if (!isRecord(value) || !Array.isArray(value.markers)) throw new Error("unexpected fixture state")
  return {
    id: readString(value, "id"),
    markers: value.markers.map(readMarker),
  }
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init)
  const value: unknown = await response.json()
  if (!response.ok) {
    throw new Error(
      "Request failed: " + path + " (" + String(response.status) + ") " + JSON.stringify(value)
    )
  }
  return value
}

async function ensureReview(baseReview: VariantsReview): Promise<string> {
  const saved = sessionStorage.getItem(UPLOAD_KEY)
  if (saved !== null) return saved
  const pictureResponse = await fetch("/api/media/" + PICTURE_PATH)
  if (!pictureResponse.ok) throw new Error("Could not load the upload picture")
  const picture = await pictureResponse.blob()
  const image = { path: PICTURE_PATH, width: PICTURE_WIDTH, commit: PICTURE_COMMIT }
  const meta = {
    sessionId: baseReview.sessionId,
    title: baseReview.title,
    question: baseReview.question,
    kind: "variants",
    issueKey: baseReview.issueKey,
    page: baseReview.page,
    tags: baseReview.tags,
    options: baseReview.options.map((option) => ({
      id: option.id,
      label: option.label,
      description: option.description,
      recommended: option.recommended,
      image,
    })),
    current: image,
    markers: baseReview.markers.map((mark) => ({
      author: mark.author,
      x: mark.x,
      y: mark.y,
      w: mark.w,
      h: mark.h,
      note: mark.note,
      ...(mark.optionId === undefined ? {} : { optionId: mark.optionId }),
      ...(mark.color === undefined ? {} : { color: mark.color }),
      ...(mark.shape === undefined ? {} : { shape: mark.shape }),
    })),
  }
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  body.append("file", picture, PICTURE_PATH)
  const uploaded = await requestJson("/api/reviews/", {
    method: "POST",
    headers: { "X-Review-Desk": "1" },
    body,
  })
  const reviewId = readString(uploaded, "reviewId")
  sessionStorage.setItem(UPLOAD_KEY, reviewId)
  return reviewId
}

function FixtureReview() {
  const { state } = useDesk()
  const serverMode = new URLSearchParams(window.location.search).get("marks") === "server"
  const snapshot = state.reviews.find((candidate) => candidate.id === "r-carousel")
  const baseReview = snapshot?.kind === "variants" ? snapshot : undefined
  const [serverReview, setServerReview] = useState<VariantsReview>()
  const [snapshotCount, setSnapshotCount] = useState(0)
  const [failure, setFailure] = useState<string>()

  useEffect(() => {
    const base = baseReview
    if (!serverMode || base === undefined) return
    let active = true
    async function load() {
      const reviewId = await ensureReview(base)
      const next = readState(await requestJson("/fixture/state/" + encodeURIComponent(reviewId)))
      if (!active) return
      setServerReview({ ...base, id: next.id, markers: next.markers })
      setSnapshotCount((count) => count + 1)
    }
    function reportLoadFailure(error: unknown) {
      if (active) setFailure(error instanceof Error ? error.message : String(error))
    }
    function refresh() {
      void load().catch(reportLoadFailure)
    }
    void load().catch(reportLoadFailure)
    window.addEventListener("fixture-refresh", refresh)
    return () => {
      active = false
      window.removeEventListener("fixture-refresh", refresh)
    }
  }, [serverMode, baseReview])

  if (failure !== undefined) {
    return <p role="alert" data-testid="fixture-error">{failure}</p>
  }
  const review = serverMode ? serverReview : baseReview
  if (review === undefined) return null
  return (
    <div data-testid="variants-fixture" data-review-id={review.id} data-ready="true" data-snapshot-count={snapshotCount}>
      <ReviewVariantsScreen review={review} />
    </div>
  )
}

export function FixtureRoot() {
  const [initialState, setInitialState] = useState<DeskState>()
  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, search))
    })
  }, [])

  if (!initialState) return null
  return (
    <DeskProvider initialState={initialState}>
      <TooltipProvider>
        <Toaster>
          <LeaveGuardProvider>
            <FixtureReview />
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
  webFolder: string
): Promise<string> {
  const webSrc = join(webFolder, "src")
  const outDir = join(tmpRoot, "dist")
  await mkdir(tmpRoot, { recursive: true })
  await symlink(join(webFolder, "node_modules"), join(tmpRoot, "node_modules"))
  await writeFile(join(tmpRoot, "index.html"), indexHtml(), "utf8")
  await writeFile(join(tmpRoot, "fixture.css"), fixtureCss(webSrc), "utf8")
  await writeFile(join(tmpRoot, "vite.config.mts"), viteConfig(tmpRoot, webSrc), "utf8")
  await writeFile(join(tmpRoot, "main.tsx"), mainTsx(), "utf8")
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureAppTsx(), "utf8")
  return outDir
}
