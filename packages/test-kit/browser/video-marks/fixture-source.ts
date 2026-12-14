import { mkdir, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk Video Fixture</title>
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
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import { deskStateFromSnapshot } from "@/lib/desk-snapshot"
import { readInitialSnapshot } from "@/lib/snapshot-stream"
import type { DeskState } from "@/lib/types"
import type { VideoReview } from "@/lib/video-view"
import { ReviewVideoScreen } from "@/screens/review-video"
import type { ReviewStatus } from "@easter-review-desk-mcp/contract/domain/review"
import type {
  MarkColor,
  Marker,
  MarkShape,
} from "@easter-review-desk-mcp/contract/domain/mark"

const REVIEW_KEY = "video-marks-review-v1"

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function readString(value: Record<string, unknown>, key: string): string {
  const field = value[key]
  if (typeof field !== "string") throw new Error("expected a string: " + key)
  return field
}

function readNumber(value: Record<string, unknown>, key: string): number {
  const field = value[key]
  if (typeof field !== "number") throw new Error("expected a number: " + key)
  return field
}

function readColor(value: Record<string, unknown>): MarkColor | undefined {
  const field = value.color
  if (field === undefined) return undefined
  if (
    field === "red" ||
    field === "blue" ||
    field === "green" ||
    field === "yellow" ||
    field === "purple"
  ) {
    return field
  }
  throw new Error("invalid mark color")
}

function readShape(value: Record<string, unknown>): MarkShape | undefined {
  const field = value.shape
  if (field === undefined) return undefined
  if (field === "rect" || field === "ellipse") return field
  throw new Error("invalid mark shape")
}

function readMarker(value: unknown): Marker {
  if (!isRecord(value)) throw new Error("expected a marker object")
  const author = value.author
  if (author !== "agent" && author !== "user") {
    throw new Error("invalid mark author")
  }
  const time = value.time
  if (typeof time !== "number") throw new Error("expected a video mark time")
  const color = readColor(value)
  const shape = readShape(value)
  return {
    id: readString(value, "id"),
    n: readNumber(value, "n"),
    author,
    x: readNumber(value, "x"),
    y: readNumber(value, "y"),
    w: readNumber(value, "w"),
    h: readNumber(value, "h"),
    note: readString(value, "note"),
    time,
    ...(color === undefined ? {} : { color }),
    ...(shape === undefined ? {} : { shape }),
  }
}

function readMediaSrc(value: Record<string, unknown>): string | undefined {
  const media = value.media
  if (!isRecord(media) || !Array.isArray(media.files)) return undefined
  const first: unknown = media.files[0]
  if (!isRecord(first)) return undefined
  const name = first.name
  return typeof name === "string" ? "/api/media/" + encodeURIComponent(name) : undefined
}

function readStatus(value: Record<string, unknown>): ReviewStatus {
  const field = value.status
  if (
    field === "waiting-user" ||
    field === "waiting-agent" ||
    field === "decided" ||
    field === "superseded"
  ) {
    return field
  }
  throw new Error("invalid review status")
}

function readState(value: unknown): {
  id: string
  status: ReviewStatus
  markers: Marker[]
  src?: string
} {
  if (!isRecord(value) || !Array.isArray(value.markers)) {
    throw new Error("unexpected mark state")
  }
  const src = readMediaSrc(value)
  return {
    id: readString(value, "id"),
    status: readStatus(value),
    markers: value.markers.map(readMarker),
    ...(src === undefined ? {} : { src }),
  }
}

function readUpload(value: unknown): { reviewId: string } {
  if (!isRecord(value)) throw new Error("expected an upload response object")
  return { reviewId: readString(value, "reviewId") }
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init)
  const value: unknown = await response.json()
  if (!response.ok) {
    throw new Error(
      "Request failed: " +
        path +
        " (" +
        String(response.status) +
        ") " +
        JSON.stringify(value)
    )
  }
  return value
}

async function ensureServerReview(
  baseReview: VideoReview,
  options: { zeroFrame: boolean; closed: boolean }
): Promise<string> {
  const saved = sessionStorage.getItem(REVIEW_KEY)
  if (saved !== null) return saved
  // This copy is marked with a header, so a test can hold back the video element's own requests alone.
  const mediaResponse = await fetch(baseReview.src, {
    headers: { "x-fixture-prefetch": "1" },
  })
  if (!mediaResponse.ok) {
    throw new Error("Could not load video fixture: " + String(mediaResponse.status))
  }
  const videoBlob = await mediaResponse.blob()
  const markers = baseReview.markers.flatMap((mark) =>
    mark.time === undefined
      ? []
      : [
          {
            author: mark.author,
            x: mark.x,
            y: mark.y,
            w: mark.w,
            h: mark.h,
            note: mark.note,
            time: mark.time,
            ...(mark.color === undefined ? {} : { color: mark.color }),
            ...(mark.shape === undefined ? {} : { shape: mark.shape }),
          },
        ]
  )
  if (options.zeroFrame) {
    markers.push({
      author: "agent",
      x: 0.55,
      y: 0.2,
      w: 0.3,
      h: 0.3,
      note: "Keretes agent jelölés a felvétel legelején.",
      time: 0,
      color: "red",
      shape: "rect",
    })
  }
  const meta = {
    sessionId: baseReview.sessionId,
    title: baseReview.title,
    question: baseReview.question,
    kind: "video",
    issueKey: baseReview.issueKey,
    page: baseReview.page,
    tags: baseReview.tags,
    src: "recording.mp4",
    markers,
  }
  const body = new FormData()
  body.set("meta", JSON.stringify(meta))
  body.append("file", videoBlob, "recording.mp4")
  const uploaded = readUpload(
    await requestJson("/api/reviews/", {
      method: "POST",
      headers: { "X-Review-Desk": "1" },
      body,
    })
  )
  if (options.closed) {
    await requestJson(
      "/api/reviews/" + encodeURIComponent(uploaded.reviewId) + "/decisions",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ outcome: "accepted", note: "" }),
      }
    )
  }
  sessionStorage.setItem(REVIEW_KEY, uploaded.reviewId)
  return uploaded.reviewId
}

function FixtureReview() {
  const { state } = useDesk()
  const params = new URLSearchParams(window.location.search)
  const serverMode = params.get("marks") === "server"
  const zeroFrame = params.get("zero") === "1"
  const closed = params.get("closed") === "1"
  const snapshot = state.reviews.find(
    (candidate) => candidate.id === "r-skeleton-video"
  )
  const baseReview = snapshot?.kind === "video" ? snapshot : undefined
  const [serverReview, setServerReview] = useState<VideoReview>()
  const [failure, setFailure] = useState<string>()

  const refresh = useCallback(async (id: string) => {
    const next = readState(
      await requestJson("/fixture/state/" + encodeURIComponent(id))
    )
    setServerReview(
      (current) =>
        current && {
          ...current,
          id: next.id,
          status: next.status,
          markers: next.markers,
          ...(next.src === undefined ? {} : { src: next.src }),
        }
    )
  }, [])

  // A test can ask for a review refresh at a chosen moment, like a live update arriving.
  useEffect(() => {
    const reviewId = serverReview?.id
    if (reviewId === undefined) return
    const onRefresh = () => {
      void refresh(reviewId)
    }
    window.addEventListener("fixture-refresh", onRefresh)
    return () => {
      window.removeEventListener("fixture-refresh", onRefresh)
    }
  }, [refresh, serverReview?.id])

  useEffect(() => {
    if (!serverMode || baseReview === undefined) return
    let active = true
    async function load(source: VideoReview) {
      const reviewId = await ensureServerReview(source, { zeroFrame, closed })
      const next = readState(
        await requestJson("/fixture/state/" + encodeURIComponent(reviewId))
      )
      if (!active) return
      setServerReview({
        ...source,
        id: next.id,
        status: next.status,
        markers: next.markers,
        src: next.src ?? source.src,
      })
    }
    void load(baseReview).catch((error: unknown) => {
      if (active) {
        setFailure(error instanceof Error ? error.message : String(error))
      }
    })
    return () => {
      active = false
    }
  }, [serverMode, baseReview, zeroFrame, closed])

  function reportFailure(error: unknown) {
    setFailure(error instanceof Error ? error.message : String(error))
  }

  const actions: MarkActions = {
    updateMark(id, markerId, change) {
      void (async () => {
        try {
          await requestJson(
            "/api/reviews/" +
              encodeURIComponent(id) +
              "/markers/" +
              encodeURIComponent(markerId),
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
            "/api/reviews/" +
              encodeURIComponent(id) +
              "/markers/" +
              encodeURIComponent(markerId),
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
  const review = serverMode ? serverReview : baseReview
  if (review === undefined) return null
  return (
    <MarkActionsProvider actions={actions}>
      <div data-testid="review-marks" data-review-id={review.id}>
        <ReviewVideoScreen review={review} />
      </div>
    </MarkActionsProvider>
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
            <div data-testid="video-fixture">
              <FixtureReview />
            </div>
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
  await writeFile(
    join(tmpRoot, "vite.config.mts"),
    viteConfig(tmpRoot, webSrc),
    "utf8"
  )
  await writeFile(join(tmpRoot, "main.tsx"), mainTsx(), "utf8")
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureAppTsx(), "utf8")
  return outDir
}
