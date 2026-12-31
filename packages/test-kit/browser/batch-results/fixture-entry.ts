export const main = `import { useEffect, useMemo, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { Schema } from "effect"
import { Decision } from "@easter-review-desk/domain-schemas/decision"
import { Batch, Review } from "@easter-review-desk/domain-schemas/review"
import { AppShellProviders } from "@/components/app-providers"
import { AppHeader } from "@/components/app-header"
import { AppSidebar } from "@/components/app-sidebar"
import { LeaveDialog } from "@/components/review/leave-guard"
import { LeaveGuardProvider } from "@easter-review-desk/review-state/components/review/leave-guard"
import { ScrollArea } from "@/components/ui/scroll-area"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { ThemeProvider } from "@/components/theme-provider"
import { feedback } from "@/lib/desk-context"
import { initialScreenFromSearch } from "@easter-review-desk/desk-navigation/desk-navigation"
import { DeskProvider, useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import type { BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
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

document.documentElement.dataset.fixtureFrameWrites = "0"
document.documentElement.dataset.fixtureFinishAnswers = "0"
const browserFetch = window.fetch.bind(window)
window.fetch = async (input, init) => {
  const response = await browserFetch(input, init)
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url
  const pathname = new URL(url, location.href).pathname
  let counter: "fixtureFrameWrites" | "fixtureFinishAnswers" | undefined
  if (init?.method === "PATCH" && pathname.includes("/frames/")) {
    counter = "fixtureFrameWrites"
  }
  if (init?.method === "POST" && pathname.endsWith("/frames/finish")) {
    counter = "fixtureFinishAnswers"
  }
  if (!counter) return response
  const key = counter
  const read = response.json.bind(response)
  response.json = async () => {
    const body = await read()
    const { dataset } = document.documentElement
    dataset[key] = String(Number(dataset[key] ?? "0") + 1)
    return body
  }
  return response
}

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

function peerReview(id: string, createdAt: string) {
  return Schema.decodeUnknownSync(Review)({
    id,
    kind: "text",
    title: "Másik tétel " + id,
    question: "Rendben van?",
    issueKey: "SHOP-104",
    sessionId: "s-w22",
    page: "Admin oldalak",
    tags: [],
    status: "waiting-user",
    createdAt,
    rounds: [],
    options: [],
    markers: [],
    comments: [],
    before: { label: "Előtte", text: "a" },
    after: { label: "Utána", text: "b" },
  })
}

function FixtureShell({
  initialReview,
  peerIds,
}: {
  initialReview: BatchReview
  peerIds: string[]
}) {
  const { state } = useDesk()
  const [loaded, setLoaded] = useState({ review: initialReview, loadKey: 0 })
  const [loading, setLoading] = useState(false)
  const [synced, setSynced] = useState(false)
  const syncedReview = state.reviews.find(
    (item) => item.id === initialReview.id
  )
  if (!synced && syncedReview !== undefined && syncedReview !== initialReview)
    setSynced(true)
  const wasInbox = useRef(false)
  const screenName = state.screen.name
  const screenReviewId =
    state.screen.name === "review" ? state.screen.reviewId : undefined

  useEffect(() => {
    if (screenName !== "review") {
      wasInbox.current = true
      return
    }
    if (screenReviewId && peerIds.includes(screenReviewId)) {
      wasInbox.current = false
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
  const [liveDesk, setLiveDesk] = useState<BatchReview>()
  const previousDesk = useRef(deskReview)
  const previousLoaded = useRef(loaded.review)
  if (previousLoaded.current !== loaded.review) {
    previousLoaded.current = loaded.review
    previousDesk.current = deskReview
    setLiveDesk(undefined)
  } else if (previousDesk.current !== deskReview) {
    previousDesk.current = deskReview
    if (deskReview && deskReview.kind === "batch") setLiveDesk(deskReview)
  }
  const currentReview: BatchReview = useMemo(() => {
    if (!deskReview || deskReview.kind !== "batch") return loaded.review
    const closedInDesk = deskReview.status !== "waiting-user"
    const decisionId = closedInDesk
      ? deskReview.decisionId
      : loaded.review.decisionId
    return {
      ...loaded.review,
      status: closedInDesk ? deskReview.status : loaded.review.status,
      ...(decisionId === undefined ? {} : { decisionId }),
      rounds: closedInDesk ? deskReview.rounds : loaded.review.rounds,
      comments:
        deskReview.comments.length > loaded.review.comments.length
          ? deskReview.comments
          : loaded.review.comments,
      ...(liveDesk ? { frames: liveDesk.frames, markers: liveDesk.markers } : {}),
    }
  }, [deskReview, loaded.review, liveDesk])

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0">
        <ScrollArea className="h-full">
          <div
            className="relative flex min-h-full flex-col"
            data-fixture-load={String(loaded.loadKey)}
          >
            <AppHeader />
            {screenName === "inbox" ? (
              <InboxScreen />
            ) : screenReviewId && peerIds.includes(screenReviewId) ? (
              <p data-fixture-peer={screenReviewId}>
                Másik tétel: {screenReviewId}
              </p>
            ) : synced && !loading && screenReviewId === loaded.review.id ? (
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
  const peerCount = Number(new URLSearchParams(location.search).get("peers") ?? "0")
  const peers = Array.from({ length: peerCount }, (_, index) =>
    peerReview(
      "peer-" + String(index + 1),
      "2026-12-11T15:" + String(10 + index * 10).padStart(2, "0") + ":00.000Z"
    )
  )
  const reviews = [...peers, review]
  const registered = await fetch("/event-feed/desk", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      reviews,
      decisions,
      submissions: [],
      sessions: [],
      issues: [],
    }),
  })
  if (!registered.ok) throw new Error("Could not register the desk state")
  await createTranslations()
  createRoot(root).render(
    <ThemeProvider>
      <DeskProvider feedback={feedback} initialScreen={initialScreenFromSearch}
        initialState={{
          reviews,
          decisions,
          sessions: [],
          submissions: [],
          issues: [],
          now: review.createdAt,
          screen: { name: "review", reviewId: id },
        }}
      >
        <AppShellProviders>
          <LeaveGuardProvider dialog={LeaveDialog}>
            <FixtureShell
              initialReview={review}
              peerIds={peers.map((peer) => peer.id)}
            />
          </LeaveGuardProvider>
        </AppShellProviders>
      </DeskProvider>
    </ThemeProvider>
  )
}

void mount().catch((error: unknown) => {
  document.body.textContent = String(error)
})
`
