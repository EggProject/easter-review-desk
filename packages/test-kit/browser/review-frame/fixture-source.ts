import { mkdir, symlink, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { join } from "node:path"

function indexHtml(): string {
  return `<!doctype html>
<html lang="hu">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Review Desk Fixture</title>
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

function fixtureAppTsx(): string {
  return `import { useEffect, useState } from "react"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { InboxFilterProvider } from "@easter-review-desk/review-state/components/inbox-filter-context"
import { LeaveDialog } from "@/components/review/leave-guard"
import {
  LeaveGuardProvider,
  useLeaveGuard,
  useReportDraft,
} from "@easter-review-desk/review-state/components/review/leave-guard"
import { ReviewFrame } from "@/components/review/review-frame"
import { useMaximized } from "@easter-review-desk/review-state/components/review/review-maximized"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { Toggle } from "@/components/ui/toggle"
import { TooltipProvider } from "@/components/ui/tooltip"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import { feedback } from "@/lib/desk-context"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import type { DraftReport } from "@easter-review-desk/review-state/lib/leave-guard"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { DeskState, Review } from "@easter-review-desk/review-state/lib/types"

type FrameRect = {
  x: number
  y: number
  width: number
  height: number
}

const DEFAULT_RECT: FrameRect = { x: 10, y: 30, width: 40, height: 70 }

function FixtureViewer({
  review,
  draftKind,
  markNote,
  rect,
  markingMode,
  onToggleMarkingMode,
  onOpenMarkForm,
  onStartCapture,
  onStartEdit,
  onCancelDraft,
  onChangeMarkNote,
  onOpenSameReview,
}: {
  review: Review
  draftKind: "none" | "mark" | "capture" | "edit"
  markNote: string
  rect: FrameRect
  markingMode: boolean
  onToggleMarkingMode: (pressed: boolean) => void
  onOpenMarkForm: () => void
  onStartCapture: () => void
  onStartEdit: () => void
  onCancelDraft: () => void
  onChangeMarkNote: (value: string) => void
  onOpenSameReview: () => void
}) {
  const maximized = useMaximized()
  const report: DraftReport = draftKind === "none" ? null : "draft"
  useReportDraft(report)
  useScreenKeys(draftKind === "none" ? {} : { Escape: onCancelDraft })

  return (
    <div
      data-testid="fixture-viewer"
      data-maximized={maximized ? "true" : "false"}
      className="flex flex-col gap-4 p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Toggle
          pressed={markingMode}
          onPressedChange={onToggleMarkingMode}
          aria-label="Jelölés rajzolása"
        >
          Jelölés rajzolása
        </Toggle>
        <Button variant="outline" onClick={onOpenMarkForm}>
          Jelölőűrlap nyitása
        </Button>
        <Button variant="outline" onClick={onStartCapture}>
          HTML képkérés
        </Button>
        <Button variant="outline" onClick={onStartEdit}>
          Saját jelölés szerkesztése
        </Button>
        <Button variant="outline" onClick={onOpenSameReview}>
          Jelenlegi cél
        </Button>
        <Badge variant="secondary" data-testid="draft-kind-badge">
          {draftKind}
        </Badge>
      </div>

      <div
        data-testid="fixture-stage"
        className="flex min-h-64 flex-col gap-2 rounded-lg border p-4"
      >
        <p className="text-sm font-medium">{review.question}</p>
        <div
          data-testid="frame-coords"
          data-x={rect.x}
          data-y={rect.y}
          data-width={rect.width}
          data-height={rect.height}
          className="text-xs text-muted-foreground"
        >
          Keret: {rect.x}, {rect.y}, {rect.width}, {rect.height}
        </div>
      </div>

      {draftKind !== "none" && (
        <div data-testid="mark-draft-form" className="rounded-lg border p-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="mark-note-input">
                Jelölés megjegyzése
              </FieldLabel>
              <Textarea
                id="mark-note-input"
                value={markNote}
                disabled={draftKind === "capture"}
                onChange={(event) => {
                  onChangeMarkNote(event.target.value)
                }}
              />
            </Field>
            <div className="flex gap-2">
              <Button disabled={draftKind === "capture"}>Mentés</Button>
              <Button variant="outline" onClick={onCancelDraft}>
                Mégse
              </Button>
            </div>
          </FieldGroup>
        </div>
      )}
    </div>
  )
}

function FixtureSidePanel({
  activeTab,
  onTabChange,
  verdict,
  onVerdictChange,
  decisionNote,
  onDecisionNoteChange,
  commentText,
  onCommentTextChange,
}: {
  activeTab: string
  onTabChange: (tab: string) => void
  verdict: string
  onVerdictChange: (value: string) => void
  decisionNote: string
  onDecisionNoteChange: (value: string) => void
  commentText: string
  onCommentTextChange: (value: string) => void
}) {
  const { state } = useLeaveGuard()
  const locked = state === "draft"
  useReportDraft(decisionNote.trim().length > 0 ? "note" : null)
  useReportDraft(commentText.trim().length > 0 ? "note" : null)
  const [submittedCount, setSubmittedCount] = useState(0)
  const [commentCount, setCommentCount] = useState(0)

  return (
    <div data-testid="fixture-side-panel" className="flex flex-col gap-4 p-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={locked}>
          Nézetváltás
        </Button>
        <Button variant="outline" disabled={locked}>
          Szélességváltás
        </Button>
        <Button variant="outline" disabled={locked}>
          Képcsere
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={onTabChange}>
        <TabsList>
          <TabsTrigger value="decision">Döntés</TabsTrigger>
          <TabsTrigger value="log">Napló</TabsTrigger>
          <TabsTrigger value="comments">Megjegyzések</TabsTrigger>
        </TabsList>
        <TabsContent value="decision" className="flex flex-col gap-4 pt-3">
          <FieldSet>
            <FieldLegend variant="label">Kimenetel</FieldLegend>
            <RadioGroup value={verdict} onValueChange={onVerdictChange}>
              <FieldGroup className="gap-2">
                <Field orientation="horizontal">
                  <RadioGroupItem value="accepted" id="verdict-accepted" />
                  <FieldLabel htmlFor="verdict-accepted">Elfogadva</FieldLabel>
                </Field>
                <Field orientation="horizontal">
                  <RadioGroupItem
                    value="accepted-with-changes"
                    id="verdict-changes"
                  />
                  <FieldLabel htmlFor="verdict-changes">
                    Elfogadva változtatással
                  </FieldLabel>
                </Field>
                <Field orientation="horizontal">
                  <RadioGroupItem value="rejected" id="verdict-rejected" />
                  <FieldLabel htmlFor="verdict-rejected">Elutasítva</FieldLabel>
                </Field>
              </FieldGroup>
            </RadioGroup>
          </FieldSet>

          <Field>
            <FieldLabel htmlFor="decision-note-input">
              Döntés megjegyzése
            </FieldLabel>
            <Textarea
              id="decision-note-input"
              value={decisionNote}
              onChange={(event) => {
                onDecisionNoteChange(event.target.value)
              }}
            />
          </Field>

          <Button
            disabled={locked}
            onClick={() => {
              setSubmittedCount((count) => count + 1)
            }}
          >
            Döntés rögzítése
          </Button>
          <span data-testid="decision-submitted-count" className="text-xs">
            {submittedCount}
          </span>
        </TabsContent>

        <TabsContent value="log" className="pt-3">
          <p className="text-sm text-muted-foreground">Döntésnapló tartalom</p>
        </TabsContent>

        <TabsContent value="comments" className="flex flex-col gap-3 pt-3">
          <Field>
            <FieldLabel htmlFor="comment-input">Új hozzászólás</FieldLabel>
            <Textarea
              id="comment-input"
              value={commentText}
              onChange={(event) => {
                onCommentTextChange(event.target.value)
              }}
            />
          </Field>
          <Button
            onClick={() => {
              setCommentCount((count) => count + 1)
            }}
          >
            Hozzászólás küldése
          </Button>
          <span data-testid="comment-submitted-count" className="text-xs">
            {commentCount}
          </span>
        </TabsContent>
      </Tabs>
    </div>
  )
}

function FixtureReviewScreen({ review }: { review: Review }) {
  const { openScreen } = useLeaveGuard()
  const [draftKind, setDraftKind] = useState<
    "none" | "mark" | "capture" | "edit"
  >("none")
  const [markNote, setMarkNote] = useState("")
  const [rect] = useState<FrameRect>(DEFAULT_RECT)
  const [markingMode, setMarkingMode] = useState(false)
  const [activeTab, setActiveTab] = useState("decision")
  const [verdict, setVerdict] = useState("accepted")
  const [decisionNote, setDecisionNote] = useState("")
  const [commentText, setCommentText] = useState("")

  return (
    <ReviewFrame
      key={review.id}
      review={review}
      panel={
        <FixtureSidePanel
          activeTab={activeTab}
          onTabChange={setActiveTab}
          verdict={verdict}
          onVerdictChange={setVerdict}
          decisionNote={decisionNote}
          onDecisionNoteChange={setDecisionNote}
          commentText={commentText}
          onCommentTextChange={setCommentText}
        />
      }
    >
      <FixtureViewer
        review={review}
        draftKind={draftKind}
        markNote={markNote}
        rect={rect}
        markingMode={markingMode}
        onToggleMarkingMode={setMarkingMode}
        onOpenMarkForm={() => {
          setDraftKind("mark")
        }}
        onStartCapture={() => {
          setDraftKind("capture")
        }}
        onStartEdit={() => {
          setDraftKind("edit")
        }}
        onCancelDraft={() => {
          setDraftKind("none")
          setMarkNote("")
        }}
        onChangeMarkNote={setMarkNote}
        onOpenSameReview={() => {
          openScreen({ name: "review", reviewId: review.id })
        }}
      />
    </ReviewFrame>
  )
}

function FixtureShell() {
  const { state, openScreen } = useDesk()
  const [searchText, setSearchText] = useState("")
  const activeReview =
    state.screen.name === "review"
      ? state.reviews.find((review) => review.id === state.screen.reviewId)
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
            <div className="flex items-center gap-2 px-4 pb-2">
              <Field className="max-w-xs">
                <FieldLabel htmlFor="shared-search-input" className="sr-only">
                  Keresés
                </FieldLabel>
                <Input
                  id="shared-search-input"
                  aria-label="Keresés"
                  placeholder="Keresés..."
                  value={searchText}
                  onChange={(event) => {
                    setSearchText(event.target.value)
                  }}
                />
              </Field>
            </div>
            <Separator />
            {activeReview ? (
              <FixtureReviewScreen review={activeReview} />
            ) : (
              <div data-testid="fixture-inbox" className="flex flex-col gap-2 p-4">
                <p className="text-sm font-medium">Várakozók listája</p>
                <div className="flex flex-wrap gap-2">
                  {state.reviews
                    .filter((review) => review.status === "waiting-user")
                    .map((review) => (
                      <Button
                        key={review.id}
                        variant="outline"
                        onClick={() => {
                          openScreen({ name: "review", reviewId: review.id })
                        }}
                      >
                        {review.id}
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
