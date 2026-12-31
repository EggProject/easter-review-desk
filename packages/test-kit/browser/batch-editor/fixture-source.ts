import { mkdir, symlink, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { join } from "node:path"

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk Batch Editor Fixture</title>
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
import { createTranslations } from "@easter-review-desk/i18n/runtime"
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

/**
 * The preloaded draft note of the fixture editor place. It is long enough to make the editor column
 * scroll at the split layout, and it is the text the full window toggles must preserve.
 */
export const seededDraftNote =
  "Előre betöltött piszkozat. A heti oszlopdiagram metszete elcsúszik a mobilszélességen, és a tengerek felirata is kicsi rajta. A kártyák közötti üres hely nem egyenletes, a szürke sávok vége lekerekített maradt, és a szűrés után is látszik a hiba. A legalsó gombsor a kereten kívül esik, a fejléc logója pedig nyújtott. A listaelemek sorköze eltér a mintától, és a kék kiemelés a rossz oszlopot fedi. A táblázat fejléce nem ragad a görgetéshez, a sorok váltakozó háttere hiányzik, és a rendezés nyila a rossz irányba mutat. A mobil menü megnyitva eltakarja a kártyákat, a bezárás gombja pedig a képernyő széle alá kerül. A keresőmező helyőrzője eltűnik, amikor a szűrő aktív, és a találatok száma sem frissül. A szűrőpanel nyitott állapotában a lap görgetése is beragad, a kiválasztott szűrő címkéje pedig levágódik."

function fixtureAppTsx(): string {
  return `import { useCallback, useEffect, useId, useRef, useState } from "react"
import type { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { Frame } from "@easter-review-desk/domain-schemas/media"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { InboxFilterProvider } from "@easter-review-desk/review-state/components/inbox-filter-context"
import { Verdict } from "@/components/review/batch/batch-parts"
import { FramePicture } from "@/components/review/batch/frame-picture"
import { LeaveDialog } from "@/components/review/leave-guard"
import {
  LeaveGuardProvider,
  useLeaveGuard,
} from "@easter-review-desk/review-state/components/review/leave-guard"
import { useMaximized } from "@easter-review-desk/review-state/components/review/review-maximized"
import { useMarkEditing } from "@/components/review/marks/mark-editor"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import type {
  MarkerRect,
  MarkPen,
} from "@/components/review/marks/picture-mark-overlay"
import { BatchScreen, type BatchEditorPlace } from "@/screens/batch"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Textarea } from "@/components/ui/textarea"
import { TooltipProvider } from "@/components/ui/tooltip"
import { feedback } from "@/lib/desk-context"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { selectedFrame, type BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { DeskState, Review } from "@easter-review-desk/review-state/lib/types"

const SEEDED_NOTE = ${JSON.stringify(seededDraftNote)}

/** The draft of the marking form of one picture: the frame drawn and the note half-written. */
type MarkDraft = { frameId: string; rect: MarkerRect | null; note: string }

/**
 * The editor place of the fixture. It stands in for the production batch detail: the marking form
 * draft it holds is the state the screen, the left list and the frame stepper read.
 */
function useFixtureEditor(review: BatchReview): BatchEditorPlace {
  const [mark, setMark] = useState<MarkDraft | null>(() => {
    const first = selectedFrame(review.frames, undefined)
    return first === undefined
      ? null
      : { frameId: first.id, rect: null, note: SEEDED_NOTE }
  })
  const [pen, setPen] = useState<MarkPen>({
    color: defaultMarkColor,
    shape: "rect",
  })
  const markEditing = useMarkEditing()
  return {
    draft: mark,
    close: () => {
      setMark(null)
    },
    content: (frame: Frame) => (
      <FixtureEditor
        key={frame.id}
        review={review}
        frame={frame}
        mark={mark}
        pen={pen}
        markEditing={markEditing}
        onDraw={(rect: MarkerRect) => {
          setMark((current) => (current ? { ...current, rect } : current))
        }}
        onNote={(note: string) => {
          setMark((current) => (current ? { ...current, note } : current))
        }}
        onPen={setPen}
        onOpen={() => {
          setMark({ frameId: frame.id, rect: null, note: "" })
        }}
        onClose={() => {
          setMark(null)
        }}
      />
    ),
  }
}

function FixtureEditor({
  review,
  frame,
  mark,
  pen,
  markEditing,
  onDraw,
  onNote,
  onPen,
  onOpen,
  onClose,
}: {
  review: BatchReview
  frame: Frame
  mark: MarkDraft | null
  pen: MarkPen
  markEditing: ReturnType<typeof useMarkEditing>
  onDraw(rect: MarkerRect): void
  onNote(note: string): void
  onPen(pen: MarkPen): void
  onOpen(): void
  onClose(): void
}) {
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const attachNote = useCallback((node: HTMLTextAreaElement | null) => {
    noteRef.current = node
    node?.focus()
  }, [])
  const fieldId = useId()
  // The prototype's cancel returns the focus to the picture detail, so the arrows step again.
  function closeDraft() {
    onClose()
    const detail = rootRef.current?.closest("[data-batch-detail]")
    if (detail instanceof HTMLElement) detail.focus()
  }
  return (
    <div
      ref={rootRef}
      data-testid="fixture-editor"
      data-frame-id={frame.id}
      data-draft-frame-id={mark?.frameId ?? ""}
      data-maximized={useMaximized() ? "true" : "false"}
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2>{frame.page} · {String(frame.shot.width)} px</h2>
        <Verdict frame={frame} />
      </div>
      <FramePicture
        review={review}
        frame={frame}
        editing={mark !== null}
        pen={pen}
        draft={mark?.rect ? { ...mark.rect, ...pen } : null}
        markEditing={markEditing}
        onDraw={(rect) => {
          if (rect) onDraw(rect)
          // The drag took the focus off the note, and the person goes on typing.
          noteRef.current?.focus()
        }}
        buttons={
          <>
            <Button disabled={mark !== null}>Rendben</Button>
            <Button variant="outline" disabled={mark !== null} onClick={onOpen}>
              Változtatni
            </Button>
          </>
        }
        form={
          mark && (
            <PictureMarkForm
              hint={mark.rect ? undefined : "Húzz keretet a képre."}
              noteRef={attachNote}
              note={mark.note}
              setNote={onNote}
              color={pen.color}
              setColor={(color) => {
                onPen({ ...pen, color })
              }}
              shape={pen.shape}
              setShape={(shape) => {
                onPen({ ...pen, shape })
              }}
              canSave={mark.rect !== null}
              onSave={closeDraft}
              onCancel={closeDraft}
            />
          )
        }
      />
      <div className="flex flex-col gap-2">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor={fieldId}>Megjegyzés az egész képhez</FieldLabel>
            <Textarea
              id={fieldId}
              aria-describedby={fieldId + "-hint"}
              defaultValue={frame.note ?? ""}
            />
            <FieldDescription id={fieldId + "-hint"}>
              Nem egy kerethez tartozik. Mentéskor a kép „Változtatás kell”
              jelzést kap.
            </FieldDescription>
          </Field>
        </FieldGroup>
        <Button type="button" variant="outline" disabled>
          Megjegyzés mentése
        </Button>
      </div>
    </div>
  )
}

function FixtureBatchPanel({
  onRecapture,
  onMarkOrdersOk,
}: {
  onRecapture(): void
  onMarkOrdersOk(): void
}) {
  return (
    <div
      data-testid="fixture-batch-panel"
      className="flex flex-col gap-3 p-4"
    >
      <h2>Jobb oldali teszttartalom</h2>
      <Button variant="outline" onClick={onRecapture}>
        A 390 képek újrakészültek
      </Button>
      <Button variant="outline" onClick={onMarkOrdersOk}>
        Rendelések 390 jóváhagyása
      </Button>
      {Array.from({ length: 60 }, (_, index) => (
        <p key={index}>Jobb oldali tesztsor {String(index + 1)}</p>
      ))}
    </div>
  )
}

const SAVED_MARKER: Marker = {
  id: "m-fixture-orders-390",
  n: 1,
  author: "agent",
  x: 0.1,
  y: 0.2,
  w: 0.4,
  h: 0.3,
  note: "Mentett jelölés a rendeléseken.",
  frameId: "f-orders-390",
}

function FixtureBatchScreen({ review }: { review: BatchReview }) {
  // The recapture stands in for a desk update: the batch arrives again without its 390 pictures.
  const [recaptured, setRecaptured] = useState(false)
  const [ordersOk, setOrdersOk] = useState(false)
  const baseFrames = recaptured
    ? review.frames.filter((frame) => frame.shot.width !== 390)
    : review.frames
  const frames = ordersOk
    ? baseFrames.map((frame) =>
        frame.id === "f-orders-390"
          ? { ...frame, verdict: "ok" as const }
          : frame
      )
    : baseFrames
  const updatedReview: BatchReview = {
    ...review,
    frames,
    markers: [...review.markers, SAVED_MARKER],
  }
  const editor = useFixtureEditor(updatedReview)
  return (
    <BatchScreen
      review={updatedReview}
      editor={editor}
      panel={
        <FixtureBatchPanel
          onRecapture={() => {
            setRecaptured(true)
          }}
          onMarkOrdersOk={() => {
            setOrdersOk(true)
          }}
        />
      }
    />
  )
}

function FixtureShell() {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const activeReview =
    state.screen.name === "review"
      ? state.reviews.find((item) => item.id === state.screen.reviewId)
      : undefined
  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          <div
            data-testid="fixture-screen"
            data-screen={state.screen.name}
            data-review-id={
              state.screen.name === "review" ? state.screen.reviewId : ""
            }
            className="relative flex min-h-full flex-col"
          >
            <AppHeader />
            {activeReview && activeReview.kind === "batch" ? (
              <FixtureBatchScreen review={activeReview} />
            ) : (
              <div data-testid="fixture-inbox" className="flex flex-col gap-2 p-4">
                <p className="text-sm font-medium">Várakozók listája</p>
                <div className="flex flex-wrap gap-2">
                  {state.reviews
                    .filter((item) => item.status === "waiting-user")
                    .map((item: Review) => (
                      <Button
                        key={item.id}
                        variant="outline"
                        onClick={() => {
                          openScreen({ name: "review", reviewId: item.id })
                        }}
                      >
                        {item.id}
                      </Button>
                    ))}
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  )
}

export function FixtureRoot() {
  const [initialState, setInitialState] = useState<DeskState>()
  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(search, snapshot)))
    })
  }, [])

  if (!initialState) return null
  return (
    <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={initialState}>
      <TooltipProvider>
        <LeaveGuardProvider dialog={LeaveDialog}>
          <InboxFilterProvider>
            <FixtureShell />
          </InboxFilterProvider>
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
  await writeFile(join(tmpRoot, "vite.config.mts"), viteConfig(tmpRoot, webSrc), "utf8")
  await writeFile(join(tmpRoot, "main.tsx"), mainTsx(), "utf8")
  await writeFile(join(tmpRoot, "fixture-app.tsx"), fixtureAppTsx(), "utf8")
  return outDir
}
