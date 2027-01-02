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
    <title>Review Desk Image Marks Fixture</title>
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
  return `import { useCallback, useEffect, useId, useRef, useState } from "react"
import { isRecord } from ${JSON.stringify(fileURLToPath(import.meta.resolve("@easter-review-desk/browser-harness/guards")))}
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider } from "@easter-review-desk/review-state/lib/desk-context"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider, useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import { PictureMarkList } from "@/components/review/marks/picture-mark-list"
import { PictureMarkOverlay, type MarkerRect } from "@/components/review/marks/picture-mark-overlay"
import { MarkActionsProvider, type MarkActions } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { draftAfterDrag } from "@easter-review-desk/review-state/lib/mark-view-drag"
import { markControls, pictureMarks } from "@easter-review-desk/review-state/lib/mark-view"
import type { Marker, MarkColor, MarkShape } from "@easter-review-desk/domain-schemas/mark"

const markerPath = ${JSON.stringify(reviewsRoutes.marker)}
const saveMarkPath = ${JSON.stringify(reviewsRoutes.saveMark)}

const REVIEW_KEY = "image-marks-review-v1"
const IMAGE_WIDTH = 390
const IMAGE_HEIGHT = 240
const SIDE_ID = "a"
const SIDE_LABEL = "Utána"
const IMAGE_NAME = "utana.png"
const AGENT_NOTE = "Az agent eredeti mondata."
const COLORLESS_NOTE = "Szín nélküli agent jelölés."

const EMPTY_DESK = {
  reviews: [],
  decisions: [],
  submissions: [],
  sessions: [],
  issues: [],
  screen: { name: "inbox" },
  now: "",
}

type PictureDraft = MarkerRect & {
  sideId: "a" | "b"
  note: string
  color: MarkColor
  shape: MarkShape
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
  return {
    id: readString(value, "id"),
    markers: value.markers.map(readMarker),
  }
}

function readUpload(value: unknown): { reviewId: string } {
  return { reviewId: readString(value, "reviewId") }
}

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init)
  const value: unknown = await response.json()
  if (!response.ok) throw new Error("Request failed: " + path + " (" + String(response.status) + ") " + JSON.stringify(value))
  return value
}

async function fetchState(reviewId: string): Promise<{ id: string; markers: Marker[] }> {
  const value = await requestJson("/fixture/state/" + encodeURIComponent(reviewId))
  return readState(value)
}

async function makePicture(): Promise<{ blob: Blob; url: string }> {
  const canvas = document.createElement("canvas")
  canvas.width = IMAGE_WIDTH
  canvas.height = IMAGE_HEIGHT
  const context = canvas.getContext("2d")
  if (context === null) throw new Error("Missing canvas context")
  context.fillStyle = "#dbe4f0"
  context.fillRect(0, 0, IMAGE_WIDTH, IMAGE_HEIGHT)
  context.fillStyle = "#93c5fd"
  context.fillRect(24, 36, 150, 120)
  context.fillStyle = "#1d4ed8"
  context.fillRect(252, 150, 112, 48)
  context.fillStyle = "#334155"
  context.fillRect(40, 190, 180, 16)
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result === null) reject(new Error("Could not make the picture"))
      else resolve(result)
    }, "image/png")
  })
  return { blob, url: canvas.toDataURL("image/png") }
}

async function ensureReview(blob: Blob): Promise<string> {
  const saved = sessionStorage.getItem(REVIEW_KEY)
  if (saved !== null) return saved
  const body = new FormData()
  const meta = {
    sessionId: "image-marks-session",
    title: "Képpár",
    question: "Hol van a hiba a képen?",
    kind: "single",
    issueKey: "SHOP-45",
    page: "Kosár",
    tags: ["marks"],
    sides: [{ id: SIDE_ID, label: SIDE_LABEL, images: [{ path: IMAGE_NAME, width: IMAGE_WIDTH, commit: "c1" }] }],
    markers: [
      {
        n: 1,
        author: "agent",
        sideId: SIDE_ID,
        width: IMAGE_WIDTH,
        x: 0.1,
        y: 0.2,
        w: 0.3,
        h: 0.4,
        color: "purple",
        shape: "ellipse",
        note: AGENT_NOTE,
      },
      {
        n: 2,
        author: "agent",
        sideId: SIDE_ID,
        width: IMAGE_WIDTH,
        x: 0.55,
        y: 0.1,
        w: 0.25,
        h: 0.3,
        note: COLORLESS_NOTE,
      },
    ],
  }
  body.set("meta", JSON.stringify(meta))
  body.append("file", blob, IMAGE_NAME)
  const value = await requestJson(${JSON.stringify(reviewsRoutes.upload + "/")}, {
    method: "POST",
    headers: ${JSON.stringify({ [uploadHeader.name]: uploadHeader.value })},
    body,
  })
  const { reviewId } = readUpload(value)
  sessionStorage.setItem(REVIEW_KEY, reviewId)
  return reviewId
}

function MarksFixture() {
  const switchId = useId()
  const viewerRef = useRef<HTMLDivElement>(null)
  const noteRef = useRef<HTMLTextAreaElement | null>(null)
  const [reviewId, setReviewId] = useState<string>()
  const [imageUrl, setImageUrl] = useState<string>()
  const [imageLoaded, setImageLoaded] = useState(false)
  const [ready, setReady] = useState(false)
  const [failure, setFailure] = useState<string>()
  const [markers, setMarkers] = useState<Marker[]>([])
  const [visible, setVisible] = useState(true)
  const [drawing, setDrawing] = useState(false)
  const [selectedId, select] = useState<string>()
  const [draft, setDraft] = useState<PictureDraft | null>(null)
  const [dragFocus, setDragFocus] = useState(0)

  const { canDraw, canToggleVisible } = markControls({
    showable: true,
    markable: true,
    visible,
    drawing,
  })

  useEffect(() => {
    let active = true
    async function load() {
      const picture = await makePicture()
      const id = await ensureReview(picture.blob)
      const state = await fetchState(id)
      if (!active) return
      setImageUrl(picture.url)
      setReviewId(id)
      setMarkers(state.markers)
      setReady(true)
    }
    void load().catch((error: unknown) => {
      if (active) setFailure(error instanceof Error ? error.message : String(error))
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (dragFocus > 0) noteRef.current?.focus()
  }, [dragFocus])

  const refresh = useCallback(async (id: string) => {
    const state = await fetchState(id)
    setMarkers(state.markers)
  }, [])

  const focusNote = useCallback((node: HTMLTextAreaElement | null) => {
    noteRef.current = node
    node?.focus()
  }, [])

  function reportFailure(error: unknown) {
    setFailure(error instanceof Error ? error.message : String(error))
  }

  function toggleDrawing(pressed: boolean) {
    setDrawing(pressed)
    setDraft(null)
  }

  function restoreFocus() {
    viewerRef.current?.querySelector<HTMLButtonElement>("[data-image-draw-toggle]")?.focus({ preventScroll: true })
  }

  function cancelDrawing() {
    toggleDrawing(false)
    restoreFocus()
  }

  useScreenKeys(drawing ? { Escape: cancelDrawing } : {})
  useReportDraft(canDraw && drawing && draft ? "draft" : null)

  function finishDrag(sideId: "a" | "b", rect: MarkerRect | null) {
    if (!rect) return
    setDraft((current) => ({
      ...draftAfterDrag(current, rect),
      color: current?.color ?? defaultMarkColor,
      shape: current?.shape ?? "rect",
      sideId,
    }))
    setDragFocus((count) => count + 1)
  }

  function setNote(note: string) {
    setDraft((current) => (current && { ...current, note }))
  }

  function setColor(color: MarkColor) {
    setDraft((current) => (current && { ...current, color }))
  }

  function setShape(shape: MarkShape) {
    setDraft((current) => (current && { ...current, shape }))
  }

  async function saveDraft() {
    if (reviewId === undefined || !canDraw || !drawing || !draft || !draft.note.trim()) return
    try {
      await requestJson(saveMarkPath.replace(":reviewId", encodeURIComponent(reviewId)), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          kind: "single",
          author: "user",
          sideId: draft.sideId,
          width: IMAGE_WIDTH,
          x: draft.x,
          y: draft.y,
          w: draft.w,
          h: draft.h,
          color: draft.color,
          shape: draft.shape,
          note: draft.note,
        }),
      })
      await refresh(reviewId)
      toggleDrawing(false)
    } catch (error) {
      reportFailure(error)
    }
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
    deleteMark(id, markerId) {
      void (async () => {
        try {
          await requestJson(
            markerPath.replace(":reviewId", encodeURIComponent(id)).replace(":markerId", encodeURIComponent(markerId)),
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

  const sideMarks = pictureMarks(markers)
    .filter((mark) => mark.sideId === SIDE_ID && mark.width === IMAGE_WIDTH)
    .sort((left, right) => left.n - right.n)
  const rows = sideMarks.map((marker) => ({ marker, label: SIDE_LABEL }))

  return (
    <TooltipProvider>
      <MarkActionsProvider actions={actions}>
        <div
          ref={viewerRef}
          data-testid="image-marks-fixture"
          data-ready={ready && imageLoaded && failure === undefined ? "true" : "false"}
          data-review-id={reviewId ?? ""}
          className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4"
        >
          {failure !== undefined && (
            <p role="alert" data-testid="fixture-error">
              {failure}
            </p>
          )}
          {ready && reviewId !== undefined && imageUrl !== undefined ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Field orientation="horizontal" className="w-auto">
                  <Switch
                    id={switchId}
                    checked={visible}
                    onCheckedChange={setVisible}
                    disabled={!canToggleVisible}
                  />
                  <FieldLabel htmlFor={switchId}>Jelölések</FieldLabel>
                </Field>
                <Toggle
                  data-image-draw-toggle
                  variant="outline"
                  pressed={drawing}
                  onPressedChange={toggleDrawing}
                  disabled={!canDraw}
                >
                  Jelölés rajzolása
                </Toggle>
              </div>
              {canDraw && drawing && draft ? (
                <Card size="sm" className="sticky top-0 z-10" data-testid="mark-draft-card">
                  <CardHeader>
                    <CardTitle>{SIDE_LABEL + " · " + String(IMAGE_WIDTH) + " px"}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <PictureMarkForm
                      noteRef={focusNote}
                      color={draft.color}
                      setColor={setColor}
                      shape={draft.shape}
                      setShape={setShape}
                      note={draft.note}
                      setNote={setNote}
                      onSave={() => {
                        restoreFocus()
                        void saveDraft()
                      }}
                      onCancel={() => {
                        restoreFocus()
                        toggleDrawing(false)
                      }}
                    />
                  </CardContent>
                </Card>
              ) : null}
              <div
                data-testid="mark-image"
                className="relative shrink-0"
                style={{ width: IMAGE_WIDTH }}
              >
                <img
                  src={imageUrl}
                  alt={SIDE_LABEL}
                  className="block w-full"
                  onLoad={() => {
                    setImageLoaded(true)
                  }}
                />
                <PictureMarkOverlay
                  marks={visible ? sideMarks : []}
                  label={SIDE_LABEL}
                  selectedId={selectedId}
                  onSelect={select}
                  drawing={canDraw && drawing}
                  draft={draft}
                  onFinish={(rect) => {
                    finishDrag(SIDE_ID, rect)
                  }}
                />
              </div>
              <PictureMarkList
                rows={rows}
                selectedId={selectedId}
                onSelect={select}
                emptyText="Ezen a szélességen nincs jelölés"
                editReviewId={reviewId}
              />
            </>
          ) : (
            <p>Betöltés...</p>
          )}
        </div>
      </MarkActionsProvider>
    </TooltipProvider>
  )
}

export function FixtureRoot() {
  return (
    <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={EMPTY_DESK}>
      <LeaveGuardProvider dialog={LeaveDialog}>
        <MarksFixture />
      </LeaveGuardProvider>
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
