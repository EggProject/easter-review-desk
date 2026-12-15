export const main = `import { useEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { Schema } from "effect"
import { Decision } from "@easter-review-desk-mcp/contract/domain/decision"
import { Batch } from "@easter-review-desk-mcp/contract/domain/review"
import { AppProviders } from "@/App"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { LeaveGuardProvider } from "@/components/review/leave-guard"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ThemeProvider } from "@/components/theme-provider"
import { DeskProvider, useDesk } from "@/lib/desk-context"
import type { BatchReview } from "@/lib/batch-view"
import { BatchScreen } from "@/screens/batch"
import { InboxScreen } from "@/screens/inbox"
import "./fixture.css"

const StoredPayload = Schema.Struct({
  id: Schema.String,
  status: Batch.fields.status,
  rounds: Batch.fields.rounds,
  comments: Batch.fields.comments,
  frames: Batch.fields.frames,
  markers: Batch.fields.markers,
  decisions: Schema.Array(Decision),
  decision: Schema.optional(Decision),
})

const decodeStored = Schema.decodeUnknownSync(StoredPayload)

function toBatchReview(raw: unknown): {
  review: BatchReview
  decisions: Decision[]
} {
  const stored = decodeStored(raw)
  const review = Schema.decodeUnknownSync(Batch)({
    id: stored.id,
    status: stored.status,
    frames: stored.frames,
    markers: stored.markers,
    rounds: stored.rounds,
    comments: stored.comments,
    ...(stored.decision ? { decisionId: stored.decision.id } : {}),
    title: "Admin oldalak: 13 oldal két szélességben",
    question: "Rendben vannak az admin oldalak mobilon és asztali szélességen?",
    issueKey: "SHOP-104",
    sessionId: "s-w22",
    page: "Admin oldalak",
    tags: ["admin", "képcsoport"],
    options: [],
    kind: "batch",
    createdAt: "2026-12-11T15:30:00.000Z",
  })
  return { review, decisions: [...stored.decisions] }
}

async function fetchBatchReview(id: string) {
  const response = await fetch("/fixture/state/" + encodeURIComponent(id))
  if (!response.ok) throw new Error("Could not read the stored batch")
  return toBatchReview(await response.json())
}

function FixtureShell({ initialReview }: { initialReview: BatchReview }) {
  const { state } = useDesk()
  const [loaded, setLoaded] = useState({ review: initialReview, loadKey: 0 })
  const [loading, setLoading] = useState(false)
  const wasInbox = useRef(false)
  const screenName = state.screen.name
  const screenReviewId =
    state.screen.name === "review" ? state.screen.reviewId : undefined

  useEffect(() => {
    if (screenName !== "review") {
      wasInbox.current = true
      return
    }
    if (!wasInbox.current || !screenReviewId) return
    wasInbox.current = false
    let active = true
    setLoading(true)
    void fetchBatchReview(screenReviewId)
      .then(({ review }) => {
        if (!active) return
        setLoaded((current) => ({ review, loadKey: current.loadKey + 1 }))
        setLoading(false)
      })
      .catch((error: unknown) => {
        if (!active) return
        document.body.textContent = String(error)
      })
    return () => {
      active = false
    }
  }, [screenName, screenReviewId])

  const deskReview = state.reviews.find(
    (item) => item.id === loaded.review.id && item.kind === "batch"
  )
  const currentReview: BatchReview =
    deskReview &&
    deskReview.kind === "batch" &&
    deskReview.comments.length > loaded.review.comments.length
      ? { ...loaded.review, comments: deskReview.comments }
      : loaded.review

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          <div className="relative flex min-h-full flex-col">
            <AppHeader />
            {screenName === "inbox" ? (
              <InboxScreen />
            ) : !loading && screenReviewId === loaded.review.id ? (
              <BatchScreen
                key={String(loaded.loadKey)}
                review={currentReview}
              />
            ) : null}
          </div>
        </ScrollArea>
      </SidebarInset>
    </SidebarProvider>
  )
}

async function mount() {
  const root = document.getElementById("root")
  const id = new URLSearchParams(location.search).get("review")
  if (!root || !id) throw new Error("Missing batch fixture input")
  const { review, decisions } = await fetchBatchReview(id)
  createRoot(root).render(
    <ThemeProvider>
      <DeskProvider
        initialState={{
          reviews: [review],
          decisions,
          sessions: [],
          submissions: [],
          issues: [],
          now: review.createdAt,
          screen: { name: "review", reviewId: id },
        }}
      >
        <AppProviders>
          <LeaveGuardProvider>
            <FixtureShell initialReview={review} />
          </LeaveGuardProvider>
        </AppProviders>
      </DeskProvider>
    </ThemeProvider>
  )
}

void mount().catch((error: unknown) => {
  document.body.textContent = String(error)
})
`
