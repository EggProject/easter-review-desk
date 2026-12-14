import { useEffect, useRef, type ReactNode, type RefObject } from "react"
import { cn } from "cn"
import type { Frame } from "@easter-review-desk-mcp/contract/domain/media"
import { useBatchDetail } from "@/components/review/batch/batch-detail"
import { BatchToolbar, FrameGrid } from "@/components/review/batch/batch-parts"
import {
  useBatchFrames,
  type BatchEditorDraft,
} from "@/components/review/batch/use-batch-frames"
import { ReviewFrame } from "@/components/review/review-frame"
import { useMaximized } from "@/components/review/review-maximized"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useMinWidth } from "@/hooks/use-min-width"
import { useScreenKeys } from "@/hooks/use-screen-keys"
import { batchChrome, nextOpenFrameId, type BatchReview } from "@/lib/batch-view"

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
  const editor = useBatchDetail(review)
  return <BatchViewer review={editor.review} editor={editor} panel={panel} />
}

function BatchViewer({ review, editor, panel }: {
  review: BatchReview
  editor: BatchEditorPlace
  panel?: ReactNode
}) {
  const focus = useRef<HTMLDivElement>(null)
  const batch = useBatchFrames(review, editor.draft)
  const wide = useMinWidth(900)

  function select(id: string) {
    batch.select(id)
    focus.current?.focus()
  }
  function move(offset: number) {
    if (!batch.selected || !batch.free) return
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
  return (
    <ReviewFrame review={review} ownScroll panel={panel}>
      <BatchLayout
        review={review}
        batch={batch}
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
  editor,
  wide,
  select,
  focus,
}: {
  review: BatchReview
  batch: ReturnType<typeof useBatchFrames>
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
        if (batch.free) select(id)
      }}
      wide={wide}
      selectionDisabled={!batch.free}
    />
  )
  const detail = (
    <ScrollArea
      data-batch-editor
      className={cn(
        "min-w-0",
        columns && "h-full",
        wide && !chrome.list && "min-h-0 flex-1",
        !wide && "order-first"
      )}
    >
      <div
        ref={focus}
        tabIndex={-1}
        data-batch-detail
        className="min-w-0 p-1 pr-3 outline-none"
      >
        {batch.selected && editor.content(batch.selected, {
          focus: focusDetail,
          advance: () => {
            const id = batch.selected?.id
            const next = id && nextOpenFrameId(batch.frames, id)
            if (next) select(next)
            else focusDetail()
          },
        })}
      </div>
    </ScrollArea>
  )
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 p-4">
      {chrome.toolbar && (
        <BatchToolbar
          review={review}
          width={batch.width}
          onWidth={batch.setWidth}
          disabled={!batch.free}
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
