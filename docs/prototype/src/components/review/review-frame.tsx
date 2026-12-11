import type { ReactNode } from "react"
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { useMinWidth } from "@/hooks/use-min-width"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { useDesk } from "@/lib/desk-context"
import { kindLabel, neighbourWaitingIds, statusLabel } from "@/lib/review-logic"
import type { Review } from "@/lib/types"
import { ReviewDraftProvider } from "./review-draft"
import { ReviewSidePanel } from "./review-side-panel"

function ReviewNavigation({
  neighbours,
  onOpen,
}: {
  neighbours: ReturnType<typeof neighbourWaitingIds>
  onOpen(id?: string): void
}) {
  const { prev, next, index, total } = neighbours
  if (index < 0)
    return (
      <nav
        aria-label="Várakozók közötti navigáció"
        className="flex items-center gap-2"
      >
        <span>{total} vár</span>
        <Button variant="outline" disabled={!next} onClick={() => onOpen(next)}>
          Következő váró
        </Button>
      </nav>
    )

  return (
    <nav
      aria-label="Várakozók közötti navigáció"
      className="flex items-center gap-2"
    >
      <Button
        variant="outline"
        size="icon"
        aria-label="Előző váró"
        disabled={!prev}
        onClick={() => onOpen(prev)}
      >
        <ChevronLeft data-icon="inline-start" />
      </Button>
      <span>
        {index + 1} / {total}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label="Következő váró"
        disabled={!next}
        onClick={() => onOpen(next)}
      >
        <ChevronRight data-icon="inline-end" />
      </Button>
    </nav>
  )
}

function ReviewHeader({
  review,
  neighbours,
  onOpen,
  onBack,
}: {
  review: Review
  neighbours: ReturnType<typeof neighbourWaitingIds>
  onOpen(id?: string): void
  onBack(): void
}) {
  const { state } = useDesk()
  const sessionName =
    state.sessions.find((session) => session.id === review.sessionId)?.name ??
    review.sessionId
  return (
    <header className="flex flex-wrap items-start gap-3 p-4">
      <Button variant="outline" onClick={onBack}>
        <ArrowLeft data-icon="inline-start" /> Vissza
      </Button>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h1>{review.title}</h1>
        <div className="flex flex-wrap gap-1">
          <Badge variant="secondary">{kindLabel(review.kind)}</Badge>
          <Badge variant="outline">{review.issueKey}</Badge>
          <Badge variant="outline">{sessionName}</Badge>
          <Badge variant="secondary">{statusLabel(review.status)}</Badge>
        </div>
      </div>
      <ReviewNavigation neighbours={neighbours} onOpen={onOpen} />
    </header>
  )
}

export function ReviewFrame({
  review,
  children,
  decisionSlot,
  factsSlot,
}: {
  review: Review
  children: ReactNode
  decisionSlot?: ReactNode
  factsSlot?: ReactNode
}) {
  const { state, dispatch } = useDesk()
  const wide = useMinWidth(900)
  const neighbours = neighbourWaitingIds(state, review.id)

  function open(reviewId?: string) {
    if (reviewId)
      dispatch({ type: "open-screen", screen: { name: "review", reviewId } })
  }

  function back() {
    dispatch({ type: "open-screen", screen: { name: "inbox" } })
  }

  useScreenKeys({
    "[": () => open(neighbours.prev),
    "]": () => open(neighbours.next),
    Escape: back,
  })

  return (
    <ReviewDraftProvider>
      <section
        className={
          wide
            ? "flex h-[calc(100dvh-3.5rem)] min-w-0 flex-col"
            : "flex min-w-0 flex-col"
        }
      >
        <ReviewHeader
          review={review}
          neighbours={neighbours}
          onOpen={open}
          onBack={back}
        />
        <ReviewLayout
          wide={wide}
          viewer={children}
          panel={
            <ReviewSidePanel
              review={review}
              decisionSlot={decisionSlot}
              factsSlot={factsSlot}
            />
          }
        />
      </section>
    </ReviewDraftProvider>
  )
}

function ReviewLayout({
  wide,
  viewer,
  panel,
}: {
  wide: boolean
  viewer: ReactNode
  panel: ReactNode
}) {
  if (!wide)
    return (
      <>
        {viewer}
        {panel}
      </>
    )
  return (
    <div className="min-h-0 flex-1">
      <ResizablePanelGroup orientation="horizontal">
        <ResizablePanel defaultSize="68%" minSize="28%">
          <div className="flex h-full flex-col overflow-auto">{viewer}</div>
        </ResizablePanel>
        <ResizableHandle
          withHandle
          aria-label="A nézet és a döntési panel méretezése"
        />
        <ResizablePanel defaultSize="32%" minSize="210px">
          <div className="h-full overflow-y-auto">{panel}</div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
