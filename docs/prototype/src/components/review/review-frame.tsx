import { useLeaveGuard } from "@/components/review/leave-guard"
import { useEffect, useRef, type ReactNode } from "react"
import { cn } from "cn"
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
  const { state: guardState } = useLeaveGuard()
  const { prev, next, index, total } = neighbours
  if (index < 0)
    return (
      <nav
        aria-label="Várakozók közötti navigáció"
        className="flex items-center gap-2"
      >
        <span>{total} vár</span>
        <Button
          variant="outline"
          disabled={!next || guardState === "saving"}
          onClick={() => onOpen(next)}
        >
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
        disabled={!prev || guardState === "saving"}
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
        disabled={!next || guardState === "saving"}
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
  const { state: guardState } = useLeaveGuard()
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    titleRef.current?.focus()
  }, [review.id])
  const sessionName =
    state.sessions.find((session) => session.id === review.sessionId)?.name ??
    review.sessionId
  return (
    <header className="flex flex-wrap items-start gap-3 p-4">
      <Button
        variant="outline"
        disabled={guardState === "saving"}
        onClick={onBack}
      >
        <ArrowLeft data-icon="inline-start" /> Vissza
      </Button>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h1 ref={titleRef} tabIndex={-1} className="outline-none">
          {review.title}
        </h1>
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
}: {
  review: Review
  children: ReactNode
  decisionSlot?: ReactNode
}) {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const wide = useMinWidth(900)
  const neighbours = neighbourWaitingIds(state, review.id)

  function open(reviewId?: string) {
    if (reviewId) openScreen({ name: "review", reviewId })
  }

  function back() {
    openScreen({ name: "inbox" })
  }

  useScreenKeys({
    "[": () => open(neighbours.prev),
    "]": () => open(neighbours.next),
    Escape: back,
  })

  return (
    <ReviewDraftProvider>
      <section
        className={cn(
          "flex min-w-0 flex-col",
          wide && "h-[calc(100dvh-3.5rem)]"
        )}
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
            <ReviewSidePanel review={review} decisionSlot={decisionSlot} />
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
  return (
    <div className="min-h-0 flex-1">
      <ResizablePanelGroup
        orientation="horizontal"
        className={cn(
          !wide &&
            "h-auto! flex-col! overflow-visible! *:data-[slot=resizable-panel]:max-h-none! *:data-[slot=resizable-panel]:flex-none!"
        )}
      >
        <ResizablePanel
          defaultSize="68%"
          minSize="28%"
          className={cn(!wide && "w-full flex-none! overflow-visible!")}
        >
          <div className={cn("flex flex-col", wide && "h-full overflow-auto")}>
            {viewer}
          </div>
        </ResizablePanel>
        <ResizableHandle
          withHandle
          className={cn(!wide && "hidden")}
          aria-label="A nézet és a döntési panel méretezése"
        />
        <ResizablePanel
          defaultSize="32%"
          minSize="210px"
          className={cn(!wide && "w-full flex-none! overflow-visible!")}
        >
          <div className={cn(wide && "h-full overflow-y-auto")}>{panel}</div>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
