import { eventsRoutes } from "@easter-review-desk/http-contract/events/group"
import { mediaRoutes } from "@easter-review-desk/http-contract/media/group"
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
  return `import { useEffect, useState } from "react"
import { isRecord } from ${JSON.stringify(fileURLToPath(import.meta.resolve("@easter-review-desk/browser-harness/guards")))}
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { decodeLiveEvent } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { VariantsReview } from "@/components/review/variants/variants-review"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import { ReviewVariantsScreen } from "@/screens/review-variants"

const readPath = ${JSON.stringify(mediaRoutes.read)}

const UPLOAD_KEY = "image-variants-review-v1"
const PICTURE_PATH = "picture-18.svg"
const PICTURE_WIDTH = 1280
const PICTURE_COMMIT = "a1b2c3d"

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
  const pictureResponse = await fetch(readPath.replace(":key", encodeURIComponent(PICTURE_PATH)))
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
      n: mark.n,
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
  const uploaded = await requestJson(${JSON.stringify(reviewsRoutes.upload + "/")}, {
    method: "POST",
    headers: ${JSON.stringify({ [uploadHeader.name]: uploadHeader.value })},
    body,
  })
  const reviewId = readString(uploaded, "reviewId")
  sessionStorage.setItem(UPLOAD_KEY, reviewId)
  return reviewId
}

async function loadStoredReview(reviewId: string) {
  return readState(await requestJson("/fixture/state/" + encodeURIComponent(reviewId)))
}

async function publishStoredReview() {
  const response = await fetch("/fixture/snapshot")
  if (!response.ok) throw new Error("Could not load the prototype snapshot: " + response.status)
  const event = decodeLiveEvent(await response.text())
  if (event.kind !== "snapshot") throw new Error("Expected the prototype snapshot")
  const base = event.state.reviews.find((candidate) => candidate.id === "r-carousel")
  if (base?.kind !== "variants") throw new Error("Missing the prototype variants review")
  const stored = await loadStoredReview(await ensureReview(base))
  const reviews = event.state.reviews.map((candidate) =>
    candidate.id === base.id ? { ...base, ...stored } : candidate
  )
  const published = await fetch(${JSON.stringify(eventsRoutes.stream)}, {
    method: "PUT",
    body: JSON.stringify({ kind: "snapshot", state: { ...event.state, reviews } }),
  })
  if (!published.ok) throw new Error("Could not publish the fixture snapshot: " + published.status)
  return stored.id
}

function FixtureReview({ reviewId }: { reviewId: string | undefined }) {
  const { state } = useDesk()
  const review = state.reviews.find((candidate) => candidate.id === (reviewId ?? "r-carousel"))
  const [refresh, setRefresh] = useState<{ markers: Marker[]; count: number }>()
  const [failure, setFailure] = useState<string>()

  useEffect(() => {
    if (reviewId === undefined) return
    let active = true
    function refreshReview(id: string) {
      void loadStoredReview(id).then(({ markers }) => {
        if (active) setRefresh((previous) => ({ markers, count: (previous?.count ?? 1) + 1 }))
      }).catch((error: unknown) => {
        if (active) setFailure(error instanceof Error ? error.message : String(error))
      })
    }
    const refresh = () => refreshReview(reviewId)
    window.addEventListener("fixture-refresh", refresh)
    return () => {
      active = false
      window.removeEventListener("fixture-refresh", refresh)
    }
  }, [reviewId])

  if (failure !== undefined) {
    return <p role="alert" data-testid="fixture-error">{failure}</p>
  }
  if (review?.kind !== "variants") return null
  return (
    <div data-testid="variants-fixture" data-review-id={review.id} data-ready="true" data-snapshot-count={refresh?.count ?? (reviewId === undefined ? 0 : 1)}>
      <ReviewVariantsScreen review={refresh === undefined ? review : { ...review, markers: refresh.markers }} />
    </div>
  )
}

export function FixtureRoot() {
  const serverMode = new URLSearchParams(window.location.search).get("marks") === "server"
  const [reviewId, setReviewId] = useState<string>()
  const [failure, setFailure] = useState<string>()
  useEffect(() => {
    if (!serverMode) return
    let active = true
    void publishStoredReview().then((id) => {
      if (!active) return
      const url = new URL(window.location.href)
      url.searchParams.set("review", id)
      window.history.replaceState(window.history.state, "", url)
      setReviewId(id)
    }).catch((error: unknown) => {
      if (active) setFailure(error instanceof Error ? error.message : String(error))
    })
    return () => { active = false }
  }, [serverMode])

  if (failure !== undefined) return <p role="alert" data-testid="fixture-error">{failure}</p>
  if (serverMode && reviewId === undefined) return null
  return (
    <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch}>
      <TooltipProvider>
        <Toaster>
          <LeaveGuardProvider dialog={LeaveDialog}>
            <FixtureReview reviewId={reviewId} />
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
