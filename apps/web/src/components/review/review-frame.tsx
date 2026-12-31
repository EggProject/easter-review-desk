import { Fragment } from "react"
import { Trans, useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { cn } from "cn"
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
} from "lucide-react"
import { useLeaveGuard } from "@easter-review-desk/review-state/components/review/leave-guard"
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
import { useWideLayout } from "@easter-review-desk/review-state/hooks/use-min-width"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import { useDesk } from "@easter-review-desk/review-state/lib/desk-context"
import { kindLabel, sortReviews, statusLabel } from "@easter-review-desk/review-state/lib/review-logic"
import type { DeskState, Review } from "@easter-review-desk/review-state/lib/types"
import { ReviewDraftProvider } from "./review-draft"
import { LowerPanelContext } from "@easter-review-desk/review-state/components/review/review-lower-panel"
import { MaximizedContext } from "@easter-review-desk/review-state/components/review/review-maximized"

function neighbourWaitingIds(
  state: DeskState,
  reviewId: string
): { prev?: string; next?: string; index: number; total: number } {
  const waiting = state.reviews.filter(
    (review) => review.status === "waiting-user"
  )
  const reviews = sortReviews(waiting, "oldest")
  const index = reviews.findIndex((review) => review.id === reviewId)
  const prev = reviews[index - 1]
  const next = reviews[index + 1]
  return {
    index,
    total: reviews.length,
    ...(prev ? { prev: prev.id } : {}),
    ...(next ? { next: next.id } : {}),
  }
}

// undefined: the list stays where the viewer draws it. null: the lower panel is not mounted yet.
function lowerPanelTarget<T>(
  lowerPanel: boolean,
  wide: boolean,
  element: T | null
): T | null | undefined {
  return lowerPanel && wide ? element : undefined
}

function ReviewNavigation({
  neighbours,
  onOpen,
}: {
  neighbours: ReturnType<typeof neighbourWaitingIds>
  onOpen: (id?: string) => void
}) {
  const { t } = useTranslation("web")
  const { prev, next, index, total } = neighbours
  if (index < 0)
    return (
      <nav
        aria-label={t("review.queue")}
        className="flex items-center gap-2"
      >
        <span><Trans ns="web" i18nKey="review.waiting" count={total} components={{ part: <Fragment /> }} /></span>
        <Button
          variant="outline"
          disabled={!next}
          onClick={() => {
            onOpen(next)
          }}
        >
          {t("review.next")}
        </Button>
      </nav>
    )

  return (
    <nav
      aria-label={t("review.queue")}
      className="flex items-center gap-2"
    >
      <Button
        variant="outline"
        size="icon"
        aria-label={t("review.previous")}
        disabled={!prev}
        onClick={() => {
          onOpen(prev)
        }}
      >
        <ChevronLeft data-icon="inline-start" />
      </Button>
      <span>
        {/* Preserve the three text runs used in the original header's font metrics. */}
        {t("review.position", { index: index + 1, total }).split(/( \/ )/u)}
      </span>
      <Button
        variant="outline"
        size="icon"
        aria-label={t("review.next")}
        disabled={!next}
        onClick={() => {
          onOpen(next)
        }}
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
  onOpen: (id?: string) => void
  onBack: () => void
  onMaximize: () => void
}) {
  const { t } = useTranslation("web")
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [maximizeTooltipOpen, setMaximizeTooltipOpen] = useState(false)
  useEffect(() => {
    function focusTitle() {
      titleRef.current?.focus()
    }
    if (!document.getElementById("splash")) {
      focusTitle()
      return
    }
    document.addEventListener("splash-removed", focusTitle, { once: true })
    return () => { document.removeEventListener("splash-removed", focusTitle) }
  }, [review.id])
  return (
    <header className="flex flex-wrap items-start gap-3 p-4">
      <Button variant="outline" onClick={onBack}>
        <ArrowLeft data-icon="inline-start" /> {t("review.back")}
      </Button>
      {/* The minimum width sends the buttons to a row of their own before a word of the title runs under them. */}
      <div className="flex min-w-32 flex-1 flex-col gap-2">
        <h1 ref={titleRef} tabIndex={-1} className="outline-none">
          {review.title}
        </h1>
        <div className="flex flex-wrap gap-1">
          <Badge variant="secondary">{kindLabel(review.kind, t)}</Badge>
          <Badge variant="outline">{review.issueKey}</Badge>
          <Badge variant="outline">{review.sessionId}</Badge>
          <Badge variant="secondary">{statusLabel(review.status, t)}</Badge>
        </div>
      </div>
      <Tooltip
        open={maximizeTooltipOpen}
        onOpenChange={(open, details) => {
          if (
            details.reason === "escape-key" &&
            details.event.target instanceof Element &&
            details.event.target.closest('[role="radio"]')
          ) {
            // Close the hovered tooltip without taking Escape from the focused decision radio.
            details.cancel()
            details.allowPropagation()
          }
          setMaximizeTooltipOpen(open)
        }}
      >
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              aria-label={t("review.full")}
              onClick={onMaximize}
            />
          }
        >
          <Maximize2 data-icon="inline-start" />
        </TooltipTrigger>
        <TooltipContent {...config.popup}>
          {t("review.fullHint")}
        </TooltipContent>
      </Tooltip>
      <ReviewNavigation neighbours={neighbours} onOpen={onOpen} />
    </header>
  )
}

export function ReviewFrame({
  review,
  children,
  panel,
  lowerPanel = false,
  ownScroll = false,
}: {
  review: Review
  children: ReactNode
  panel?: ReactNode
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
    "[": () => {
      open(neighbours.prev)
    },
    "]": () => {
      open(neighbours.next)
    },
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
          onMaximize={() => {
            setMaximized(true)
          }}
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
            panel={panel}
            lowerRef={lowerPanel ? setLowerElement : undefined}
            ownScroll={ownScroll}
            maximized={
              maximized
                ? {
                    title: review.title,
                    restore: () => {
                      setMaximized(false)
                    },
                  }
                : undefined
            }
          />
        </LowerPanelContext.Provider>
        <RestoreKey
          restore={
            maximized
              ? () => {
                  setMaximized(false)
                }
              : undefined
          }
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

type Maximized = { title: string; restore: () => void }

function MaximizedBar({ title, restore }: Maximized) {
  const { t } = useTranslation("web")
  return (
    <div className="flex items-center gap-3 px-4 py-2">
      <h2 className="min-w-0 flex-1 truncate">{title}</h2>
      <Button variant="outline" onClick={restore}>
        <Minimize2 data-icon="inline-start" />
        {t("review.exit")}{" "}
        <Kbd data-icon="inline-end" className="translate-x-0.5">
          {t("key.escape")}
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
  const { t } = useTranslation("web")
  // Bounded: the viewer has a height of its own to scroll in.
  const bounded = wide || maximized !== undefined
  const scrollClass = wide
    ? "h-full"
    : "*:data-[slot=scroll-area-viewport]:overflow-visible!"
  const upper = (
    <ScrollArea className={scrollClass}>
      <ScrollAreaPrimitive.Content style={{ minWidth: "auto" }}>
        {panel}
      </ScrollAreaPrimitive.Content>
    </ScrollArea>
  )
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
          defaultSize={`${String(config.review.viewerPct)}%`}
          minSize={`${String(config.review.viewerMinPct)}%`}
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
              <ScrollAreaPrimitive.Content
                className={cn("flex flex-col", ownScroll && wide && "h-full")}
                style={{ minWidth: "auto" }}
              >
                {viewer}
              </ScrollAreaPrimitive.Content>
              {bounded && <ScrollBar orientation="horizontal" />}
            </ScrollArea>
          </div>
        </ResizablePanel>
        <ResizableHandle
          withHandle
          className={cn(!wide && "hidden")}
          aria-label={t("review.resize")}
        />
        <ResizablePanel
          defaultSize={`${String(100 - config.review.viewerPct)}%`}
          minSize={config.review.sideMinPx}
          inert={maximized !== undefined}
          aria-hidden={maximized !== undefined || undefined}
          className={cn(
            !wide && "w-full flex-none! overflow-visible!",
            maximized && "invisible"
          )}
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
                defaultSize={`${String(config.nested.firstPct)}%`}
                minSize={`${String(config.nested.minPct)}%`}
                className={cn(!wide && "overflow-visible!")}
              >
                {upper}
              </ResizablePanel>
              <ResizableHandle
                withHandle
                className={cn(!wide && "hidden")}
                aria-label={t("review.resizeMarks")}
              />
              <ResizablePanel
                defaultSize={`${String(100 - config.nested.firstPct)}%`}
                minSize={`${String(config.nested.minPct)}%`}
                className={cn(!wide && "hidden")}
              >
                <ScrollArea className="h-full">
                  <ScrollAreaPrimitive.Content
                    ref={lowerRef}
                    className="p-4"
                    style={{ minWidth: "auto" }}
                  />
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
