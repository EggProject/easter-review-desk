import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { writeHtmlProject } from "./project.ts"

export function fixtureAppSource(viewSource: string): string {
  return `import { Predicate } from "effect"
import { useEffect, useState } from "react"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { InboxFilterProvider } from "@easter-review-desk/review-state/components/inbox-filter-context"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Toaster } from "@/components/ui/toast"
import { TooltipProvider } from "@/components/ui/tooltip"
import { feedback } from "@/lib/desk-feedback"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { deskStateFromSnapshot } from "@easter-review-desk/review-state/lib/desk-snapshot"
import { readInitialSnapshot } from "@easter-review-desk/review-state/lib/snapshot-stream"
import type { DeskState } from "@easter-review-desk/review-state/lib/types"

${viewSource}

type FixtureReview = DeskState["reviews"][number]

function isFixtureEntry(value: unknown): value is { path: string; url: string } {
  return Predicate.isObject(value) &&
    typeof value.path === "string" && typeof value.url === "string"
}

function FixtureShell({ config }: { config: FixtureConfig }) {
  const { state, openScreen } = useDesk()
  const reviewId = state.screen.name === "review" ? state.screen.reviewId : undefined
  const activeReview = reviewId === undefined
    ? undefined
    : state.reviews.find((review) => review.id === reviewId)

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          <div
            data-testid="fixture-screen"
            data-screen={state.screen.name}
            data-review-id={reviewId ?? ""}
            className="relative flex min-h-full flex-col"
          >
            <AppHeader />
            {reviewContent(activeReview, config) ?? (
              <div data-testid="fixture-inbox" className="flex flex-col gap-2 p-4">
                <p className="text-sm font-medium">{inboxTitle}</p>
                <div className="flex flex-wrap gap-2">
                  {state.reviews.map((review) => {
                    const label = inboxLabel(review)
                    return label === undefined ? null : (
                      <Button
                        key={review.id}
                        variant="outline"
                        onClick={() => {
                          openScreen({ name: "review", reviewId: review.id })
                        }}
                      >
                        {label}
                      </Button>
                    )
                  })}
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
  const [config, setConfig] = useState<FixtureConfig>()
  const [error, setError] = useState<string>()

  useEffect(() => {
    const search = window.location.search
    return readInitialSnapshot((snapshot) => {
      setInitialState(deskStateFromSnapshot(snapshot, initialScreenFromSearch(search, snapshot)))
    })
  }, [])

  useEffect(() => {
    let active = true
    void fetch("/fixture/config")
      .then(async (response) => {
        const value: unknown = await response.json()
        if (!isFixtureConfig(value)) {
          throw new Error(invalidConfigMessage)
        }
        if (active) setConfig(value)
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : String(cause))
        }
      })
    return () => {
      active = false
    }
  }, [])

  if (error !== undefined) {
    return (
      <p role="alert" data-testid="fixture-error">
        {error}
      </p>
    )
  }
  if (!initialState || config === undefined) return null

  return (
    <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch} initialState={initialState}>
      <TooltipProvider>
        <Toaster>
          <LeaveGuardProvider dialog={LeaveDialog}>
            <InboxFilterProvider>
              <FixtureShell config={config} />
            </InboxFilterProvider>
          </LeaveGuardProvider>
        </Toaster>
      </TooltipProvider>
    </DeskProvider>
  )
}
`
}

export function fixtureAppTsx(): string {
  return fixtureAppSource(`import { ReviewHtmlScreen, type HtmlPaneEntries, type HtmlReview } from "@/screens/review-html"

interface FixtureConfig {
  readonly htmlOrigin: string
  readonly entriesByReview: Record<string, HtmlPaneEntries>
}

function isPaneEntries(value: unknown): value is HtmlPaneEntries {
  if (!Predicate.isObject(value)) return false
  return Object.entries(value).every(
    ([key, entry]) =>
      (key === "a" || key === "b") &&
      isFixtureEntry(entry)
  )
}

function isFixtureConfig(value: unknown): value is FixtureConfig {
  if (!Predicate.isObject(value) || typeof value.htmlOrigin !== "string") return false
  if (!Predicate.isObject(value.entriesByReview)) return false
  return Object.values(value.entriesByReview).every(isPaneEntries)
}

function StandInUpperPanel() {
  return (
    <div data-testid="standin-upper-panel" className="flex flex-col gap-3 p-4">
      <p className="font-medium">Felső panel próba</p>
      {Array.from({ length: 14 }, (_, index) => (
        <div key={index} className="rounded-md border p-3 text-sm">
          Felső görgethető elem {index + 1}
        </div>
      ))}
      <div
        data-testid="upper-test-block"
        className="rounded-md border bg-muted p-3 text-sm font-medium"
      >
        Felső panel próbatartalma
      </div>
    </div>
  )
}

function StandInLowerPanel() {
  return (
    <div data-testid="standin-lower-panel" className="flex flex-col gap-3">
      <div
        data-testid="lower-test-block"
        className="rounded-md border bg-muted p-3 text-sm font-medium"
      >
        Alsó panel próbatartalma
      </div>
      {Array.from({ length: 14 }, (_, index) => (
        <div key={index} className="rounded-md border p-3 text-sm">
          Alsó görgethető elem {index + 1}
        </div>
      ))}
    </div>
  )
}

function entriesForMode(
  review: HtmlReview,
  configured: HtmlPaneEntries,
  mode: string | null
): HtmlPaneEntries {
  const entry = configured.a
  const bundle = review.panes[0]?.bundle
  if (!entry || !bundle) return configured
  if (mode === "media") {
    const mediaUrl = bundle.files[bundle.entry]
    if (mediaUrl) return { a: { ...entry, url: mediaUrl } }
  }
  if (mode === "desk") {
    return { a: { ...entry, url: window.location.origin + new URL(entry.url).pathname } }
  }
  if (mode === "wrong-route") {
    return { a: { ...entry, url: new URL(${JSON.stringify(mediaPrefix)} + encodeURIComponent(bundle.entry), entry.url).href } }
  }
  if (mode === "other-pane" && configured.b) {
    return { ...configured, a: { ...entry, url: configured.b.url } }
  }
  return configured
}

const inboxTitle = "HTML tételek"
const invalidConfigMessage = "Invalid HTML fixture config"

function inboxLabel(review: FixtureReview) {
  return review.kind === "html" ? review.id : undefined
}

function reviewContent(review: FixtureReview | undefined, config: FixtureConfig) {
  if (review?.kind !== "html") return undefined
  const params = new URLSearchParams(window.location.search)
  const entries = entriesForMode(review, config.entriesByReview[review.id] ?? {}, params.get("entry"))
  return (
    <ReviewHtmlScreen
      review={review}
      htmlOrigin={config.htmlOrigin}
      entries={entries}
      panel={params.get("panel") === "tabs" ? undefined : <StandInUpperPanel />}
      lowerContent={<StandInLowerPanel />}
    />
  )
}
`)
}

export function writeFixtureProject(tmpRoot: string, webFolder: string, app = fixtureAppTsx()): Promise<string> {
  return writeHtmlProject(tmpRoot, webFolder, app, "Review Desk HTML Fixture")
}
