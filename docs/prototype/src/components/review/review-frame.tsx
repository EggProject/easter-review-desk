import { useLeaveGuard } from "@/components/review/leave-guard"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { cn } from "cn"
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable"
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useWideLayout } from "@/hooks/use-min-width"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { useDesk } from "@/lib/desk-context"
import { kindLabel, neighbourWaitingIds, statusLabel } from "@/lib/review-logic"
import { lowerPanelTarget } from "@/lib/review-view"
import type { Review } from "@/lib/types"
import { ReviewDraftProvider } from "./review-draft"
import { LowerPanelContext } from "./review-lower-panel"
import { MaximizedContext } from "./review-maximized"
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
  onMaximize,
}: {
  review: Review
  neighbours: ReturnType<typeof neighbourWaitingIds>
  onOpen(id?: string): void
  onBack(): void
  onMaximize(): void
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
      {/* The minimum width sends the buttons to a row of their own before a word of the title runs under them. */}
      <div className="flex min-w-32 flex-1 flex-col gap-2">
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
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              aria-label="Teljes képernyő"
              onClick={onMaximize}
            />
          }
        >
          <Maximize2 data-icon="inline-start" />
        </TooltipTrigger>
        <TooltipContent>
          Teljes képernyő: csak a tétel látszik, a teljes ablakban.
        </TooltipContent>
      </Tooltip>
      <ReviewNavigation neighbours={neighbours} onOpen={onOpen} />
    </header>
  )
}

export function ReviewFrame({
  review,
  children,
  decisionSlot,
  lowerPanel = false,
  ownScroll = false,
}: {
  review: Review
  children: ReactNode
  decisionSlot?: ReactNode
  lowerPanel?: boolean
  /** The viewer fills the height it gets and scrolls its own parts. */
  ownScroll?: boolean
}) {
  const { state } = useDesk()
  const { openScreen } = useLeaveGuard()
  const wide = useWideLayout()
  const [lowerElement, setLowerElement] = useState<HTMLDivElement | null>(null)
  const [maximized, setMaximized] = useState(false)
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
          onMaximize={() => setMaximized(true)}
        />
        <LowerPanelContext.Provider
          value={lowerPanelTarget(lowerPanel, wide, lowerElement)}
        >
          <ReviewLayout
            wide={wide}
            viewer={
              <MaximizedContext.Provider value={maximized}>
                {children}
              </MaximizedContext.Provider>
            }
            panel={
              <ReviewSidePanel review={review} decisionSlot={decisionSlot} />
            }
            lowerRef={lowerPanel ? setLowerElement : undefined}
            ownScroll={ownScroll}
            maximized={
              maximized
                ? { title: review.title, restore: () => setMaximized(false) }
                : undefined
            }
          />
        </LowerPanelContext.Provider>
        <RestoreKey
          restore={maximized ? () => setMaximized(false) : undefined}
        />
      </section>
    </ReviewDraftProvider>
  )
}

// Rendered after the viewer, so the viewer's own Escape (a half-drawn mark) acts first, and before
// the frame's, which leaves the item.
function RestoreKey({ restore }: { restore?: () => void }) {
  useScreenKeys(restore ? { Escape: restore } : {})
  return null
}

type Maximized = { title: string; restore(): void }

function MaximizedBar({ title, restore }: Maximized) {
  return (
    <div className="flex items-center gap-3 px-4 py-2">
      <h2 className="min-w-0 flex-1 truncate">{title}</h2>
      <Button variant="outline" onClick={restore}>
        <Minimize2 data-icon="inline-start" />
        Kilépés a teljes képernyőből{" "}
        <Kbd data-icon="inline-end" className="translate-x-0.5">
          Esc
        </Kbd>
      </Button>
    </div>
  )
}

function ReviewLayout({
  wide,
  viewer,
  panel,
  lowerRef,
  ownScroll,
  maximized,
}: {
  wide: boolean
  viewer: ReactNode
  panel: ReactNode
  lowerRef?: (element: HTMLDivElement | null) => void
  ownScroll: boolean
  maximized?: Maximized
}) {
  // Bounded: the viewer has a height of its own to scroll in.
  const bounded = wide || maximized !== undefined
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
          {/* Fixed and not moved in the tree: a viewer that is made anew loses a half-written mark. */}
          <div
            className={cn(
              "flex flex-col",
              wide && "h-full",
              maximized && "fixed inset-0 z-40 h-auto bg-background"
            )}
          >
            {maximized && <MaximizedBar {...maximized} />}
            <ScrollArea className={bounded ? "min-h-0 flex-1" : scrollClass}>
              <div
                className={cn("flex flex-col", ownScroll && wide && "h-full")}
              >
                {viewer}
              </div>
              {bounded && <ScrollBar orientation="horizontal" />}
            </ScrollArea>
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
