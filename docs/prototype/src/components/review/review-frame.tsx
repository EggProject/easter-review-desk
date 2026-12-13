import { useLeaveGuard } from "@/components/review/leave-guard"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { cn } from "cn"
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import { useMinWidth } from "@/hooks/use-min-width"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { useDesk } from "@/lib/desk-context"
import { kindLabel, neighbourWaitingIds, statusLabel } from "@/lib/review-logic"
import { lowerPanelTarget } from "@/lib/review-view"
import type { Review } from "@/lib/types"
import { ReviewDraftProvider } from "./review-draft"
import { LowerPanelContext } from "./review-lower-panel"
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
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    titleRef.current?.focus()
  }, [review.id])
  const sessionName =
    state.sessions.find((session) => session.id === review.sessionId)?.name ??
    review.sessionId
  return (
    <header className="flex flex-wrap items-start gap-3 p-4">
      <Button variant="outline" onClick={onBack}>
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
  lowerPanel = false,
}: {
  review: Review
  children: ReactNode
  decisionSlot?: ReactNode
  lowerPanel?: boolean
}) {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const wide = useMinWidth(900)
  const [lowerElement, setLowerElement] = useState<HTMLDivElement | null>(null)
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
        <LowerPanelContext.Provider
          value={lowerPanelTarget(lowerPanel, wide, lowerElement)}
        >
          <ReviewLayout
            wide={wide}
            viewer={children}
            panel={
              <ReviewSidePanel review={review} decisionSlot={decisionSlot} />
            }
            lowerRef={lowerPanel ? setLowerElement : undefined}
          />
        </LowerPanelContext.Provider>
      </section>
    </ReviewDraftProvider>
  )
}

function ReviewLayout({
  wide,
  viewer,
  panel,
  lowerRef,
}: {
  wide: boolean
  viewer: ReactNode
  panel: ReactNode
  lowerRef?: (element: HTMLDivElement | null) => void
}) {
  const scrollClass = wide
    ? "h-full"
    : "*:data-[slot=scroll-area-viewport]:overflow-visible!"
  const upper = <ScrollArea className={scrollClass}>{panel}</ScrollArea>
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
          <ScrollArea className={scrollClass}>
            <div className="flex flex-col">{viewer}</div>
            {wide && <ScrollBar orientation="horizontal" />}
          </ScrollArea>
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
          {lowerRef ? (
            <ResizablePanelGroup
              orientation="vertical"
              className={cn(
                !wide &&
                  "h-auto! overflow-visible! *:data-[slot=resizable-panel]:max-h-none! *:data-[slot=resizable-panel]:flex-none!"
              )}
            >
              <ResizablePanel
                defaultSize="55%"
                minSize="20%"
                className={cn(!wide && "overflow-visible!")}
              >
                {upper}
              </ResizablePanel>
              <ResizableHandle
                withHandle
                className={cn(!wide && "hidden")}
                aria-label="A döntési panel és a jelölések listájának méretezése"
              />
              <ResizablePanel
                defaultSize="45%"
                minSize="20%"
                className={cn(!wide && "hidden")}
              >
                <ScrollArea className="h-full">
                  <div ref={lowerRef} className="p-4" />
                </ScrollArea>
              </ResizablePanel>
            </ResizablePanelGroup>
          ) : (
            upper
          )}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  )
}
