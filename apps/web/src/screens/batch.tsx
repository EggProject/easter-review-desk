import { config as webConfig } from "@/config"
import { config } from "@easter-review-desk/review-state/config"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { cn } from "cn"
import { Array as Arr } from "effect"
import type { Decision } from "@easter-review-desk/domain-schemas/decision"
import type { Frame } from "@easter-review-desk/domain-schemas/media"
import { useBatchDetail } from "@/components/review/batch/batch-detail"
import { BatchToolbar, FrameGrid } from "@/components/review/batch/batch-parts"
import {
  BatchDecision,
  useCloseTarget,
} from "@/components/review/batch/batch-result"
import { useLeaveGuard } from "@easter-review-desk/review-state/components/review/leave-guard"
import {
  useBatchFrames,
  type BatchEditorDraft,
} from "@easter-review-desk/review-state/components/review/batch/use-batch-frames"
import { ReviewFrame } from "@/components/review/review-frame"
import { useMaximized } from "@easter-review-desk/review-state/components/review/review-maximized"
import { ReviewSidePanel } from "@/components/review/review-side-panel"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useWideLayout } from "@easter-review-desk/review-state/hooks/use-min-width"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import { batchChrome, nextOpenFrameId, type BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { classifyKeyFocus } from "@easter-review-desk/desk-navigation/lib/screen-keys"

/**
 * The editor place of the batch screen: the draft state of its middle editor and the content it
 * shows for one picture. The production batch detail supplies it, and the screen, the left list
 * and the frame stepper read the same draft state.
 */
export interface BatchEditorPlace {
  /** A half-written draft holds its picture in the editor: no other picture can be chosen then. */
  draft: BatchEditorDraft
  /** Ends the half-written work, freeing the editor for another picture. */
  close: () => void
  /** The editor content of one picture: the picture with its marks, its buttons and its note field. */
  content: (frame: Frame, access: { focus: () => void; advance: () => void }) => ReactNode
}

export function BatchScreen({
  review,
  editor,
  panel,
}: {
  review: BatchReview
  editor?: BatchEditorPlace
  /** The right panel content of the batch, supplied by its caller. */
  panel?: ReactNode
}) {
  return editor
    ? <BatchViewer review={review} editor={editor} panel={panel} />
    : <BatchWithDetail key={review.id} review={review} panel={panel} />
}

function BatchWithDetail({ review, panel }: { review: BatchReview; panel?: ReactNode }) {
  const [source, setSource] = useState(review)
  const [editorSource, setEditorSource] = useState(review)
  const [finished, setFinished] = useState<{
    status: BatchReview["status"]
    decisionId: string
  } | null>(null)
  const [busy, setBusy] = useState(false)

  const sameContent =
    source.frames === review.frames &&
    source.markers === review.markers
  const activeEditorSource =
    source !== review && !sameContent ? review : editorSource
  const editor = useBatchDetail(activeEditorSource)
  if (source !== review) {
    setSource(review)
    if (!sameContent) {
      setEditorSource(review)
      setFinished(null)
    } else if (editorSource.status !== review.status) {
      setEditorSource({
        ...review,
        frames: editor.review.frames,
        markers: editor.review.markers,
      })
    }
  }
  const mergedReview: BatchReview = {
    ...review,
    ...(finished ?? {}),
    frames: editor.review.frames,
    markers: editor.review.markers,
  }
  const latestReviewRef = useRef(mergedReview)
  useLayoutEffect(() => {
    latestReviewRef.current = mergedReview
  })

  function handleAcceptRemaining(updated: Frame[]) {
    const byId = new Map(updated.map((frame) => [frame.id, frame]))
    const currentReview = latestReviewRef.current
    const next: BatchReview = {
      ...currentReview,
      frames: Arr.map(currentReview.frames, (frame) =>
        frame.verdict === undefined ? byId.get(frame.id) ?? frame : frame
      ),
    }
    setEditorSource(next)
  }

  function handleFinish(decision: Decision) {
    const status: BatchReview["status"] =
      decision.outcome === "accepted" ? "decided" : "waiting-agent"
    const currentReview = latestReviewRef.current
    const next: BatchReview = {
      ...currentReview,
      status,
      decisionId: decision.id,
    }
    setFinished({ status, decisionId: decision.id })
    setEditorSource(next)
  }

  return (
    <BatchViewer
      review={mergedReview}
      editor={editor}
      panel={panel}
      busy={busy}
      onAcceptRemaining={handleAcceptRemaining}
      onFinish={handleFinish}
      onBusyChange={setBusy}
    />
  )
}

function BatchViewer({
  review,
  editor,
  panel,
  busy = false,
  onAcceptRemaining,
  onFinish,
  onBusyChange,
}: {
  review: BatchReview
  editor: BatchEditorPlace
  panel?: ReactNode
  busy?: boolean
  onAcceptRemaining?: (frames: Frame[]) => void
  onFinish?: (decision: Decision) => void
  onBusyChange?: (busy: boolean) => void
}) {
  const focus = useRef<HTMLDivElement>(null)
  const batch = useBatchFrames(review, editor.draft, webConfig.batchWidth)
  const wide = useWideLayout()
  const free = batch.free && !busy
  const { openScreen } = useLeaveGuard()
  useCloseTarget(
    review.id,
    onAcceptRemaining && onFinish
      ? {
          openScreen,
          onFinish,
          acceptRemaining: onAcceptRemaining,
        }
      : null
  )

  function select(id: string) {
    batch.select(id)
    focus.current?.focus()
  }
  function selectDecided(frame: Frame) {
    if (!free) return
    if (!batch.frames.some((visible) => visible.id === frame.id))
      batch.setWidth("all")
    select(frame.id)
  }
  function move(offset: number) {
    if (!batch.selected || !free) return
    const index = batch.list.findIndex(
      (frame) => frame.id === batch.selected?.id
    )
    const next = batch.list[index + offset]
    if (next) select(next.id)
  }
  useScreenKeys({
    ArrowRight: () => {
      move(1)
    },
    ArrowLeft: () => {
      move(-1)
    },
  })
  // Block FrameDetail's decision screen keys in capture phase while bulk approval or close is in flight.
  useEffect(() => {
    if (!busy) return
    function blockEditorKeys(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target
      if (
        target instanceof Element &&
        classifyKeyFocus((selector) => Boolean(target.closest(selector))) ===
          "field"
      )
        return
      const key = event.key.toLowerCase()
      if (key === config.keys.accept || key === config.keys.edit) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener("keydown", blockEditorKeys, { capture: true })
    return () => {
      window.removeEventListener("keydown", blockEditorKeys, { capture: true })
    }
  }, [busy])
  const sidePanel =
    panel ?? (
      <ReviewSidePanel
        review={review}
        decisionSlot={
          batch.waiting && onAcceptRemaining && onFinish ? (
            <BatchDecision
              review={review}
              selectedId={batch.selected?.id}
              selectionDisabled={!free}
              onSelect={selectDecided}
              onBusyChange={onBusyChange}
            />
          ) : undefined
        }
      />
    )
  return (
    <ReviewFrame review={review} ownScroll panel={sidePanel}>
      <BatchLayout
        review={review}
        batch={batch}
        free={free}
        busy={busy}
        editor={editor}
        wide={wide}
        select={select}
        focus={focus}
      />
    </ReviewFrame>
  )
}

function BatchLayout({
  review,
  batch,
  free,
  busy,
  editor,
  wide,
  select,
  focus,
}: {
  review: BatchReview
  batch: ReturnType<typeof useBatchFrames>
  free: boolean
  busy: boolean
  editor: BatchEditorPlace
  wide: boolean
  select: (id: string) => void
  focus: RefObject<HTMLDivElement | null>
}) {
  function focusDetail() {
    focus.current?.focus()
  }
  // The prototype's cancel: the half-written work ends and the focus returns to the picture detail.
  useScreenKeys(
    batch.free
      ? {}
      : {
          Escape: () => {
            editor.close()
            focus.current?.focus()
          },
        }
  )
  const maximized = useMaximized()
  const wasMaximized = useRef(maximized)
  useEffect(() => {
    if (maximized && !wasMaximized.current) {
      focus.current?.focus()
    }
    wasMaximized.current = maximized
  }, [maximized, focus])
  const chrome = batchChrome(maximized)
  const columns = wide && chrome.list
  const grid = (
    <FrameGrid
      frames={batch.list}
      selectedId={batch.selected?.id}
      onSelect={(id) => {
        if (free) select(id)
      }}
      wide={wide}
      selectionDisabled={!free}
    />
  )
  const detail = (
    <ScrollArea
      className={cn(
        "min-w-0",
        columns && "h-full",
        wide && !chrome.list && "min-h-0 flex-1",
        !wide && "order-first"
      )}
    >
      <ScrollAreaPrimitive.Content
        ref={focus}
        tabIndex={-1}
        data-batch-detail
        className="min-w-0 p-1 pr-3 outline-none"
        style={{ minWidth: 0 }}
      >
        <fieldset disabled={busy} className="contents">
          {batch.selected && editor.content(batch.selected, {
            focus: focusDetail,
            advance: () => {
              const id = batch.selected?.id
              const next = id && nextOpenFrameId(batch.frames, id)
              if (next) select(next)
              else focusDetail()
            },
          })}
        </fieldset>
      </ScrollAreaPrimitive.Content>
    </ScrollArea>
  )
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
      {chrome.toolbar && (
        <BatchToolbar
          review={review}
          width={batch.width}
          onWidth={batch.setWidth}
          disabled={!free}
        />
      )}
      <div
        className={cn(
          columns
            ? "grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,2fr)] grid-rows-[minmax(0,1fr)] gap-4"
            : "flex flex-col gap-4",
          wide && !chrome.list && "min-h-0 flex-1"
        )}
      >
        {chrome.list && grid}
        {detail}
      </div>
    </div>
  )
}
