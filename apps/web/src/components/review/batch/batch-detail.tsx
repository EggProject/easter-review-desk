import { PixelWidth } from "../pixel-width"
import { useTranslation } from "@easter-review-desk/i18n/react"
import { reviewsRoutes } from "@easter-review-desk/http-contract/reviews/group"
import { config } from "@easter-review-desk/review-state/config"
import { useCallback, useRef, useState } from "react"
import { Check, Pencil } from "lucide-react"
import { Array as Arr, Schema } from "effect"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import { Marker } from "@easter-review-desk/domain-schemas/mark"
import type { BatchResultRequest, SaveMarkRequest } from "@easter-review-desk/http-contract/reviews/requests"
import { useReportDraft } from "@easter-review-desk/review-state/components/review/leave-guard"
import { MarkActionsProvider } from "@easter-review-desk/review-state/components/review/marks/mark-actions"
import { PictureMarkForm } from "@/components/review/marks/picture-mark-form"
import type { MarkerRect, MarkPen } from "@/components/review/marks/picture-mark-overlay"
import { errorText, toastTitle } from "@easter-review-desk/review-state/lib/feedback"
import { responseError } from "@easter-review-desk/review-state/lib/response-error"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { toast } from "@/components/ui/toast"
import { useScreenKeys } from "@easter-review-desk/desk-navigation/hooks/use-screen-keys"
import { markersOfFrame, type BatchReview } from "@easter-review-desk/review-state/lib/batch-view"
import { upsert } from "@easter-review-desk/review-state/lib/desk-reducer"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { Verdict } from "./batch-parts"
import { FrameComment } from "./frame-comment"
import { FramePicture } from "./frame-picture"
import { OkQuestion } from "./ok-question"
import type { BatchEditorDraft } from "@easter-review-desk/review-state/components/review/batch/use-batch-frames"

const startPen: MarkPen = { color: defaultMarkColor, shape: "rect" }
const decodeFrame = Schema.decodeUnknownSync(Frame)
const decodeMarker = Schema.decodeUnknownSync(Marker)

export async function write(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  payload?: object
): Promise<unknown> {
  const response = await fetch(path, {
    method,
    headers: { "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })
  if (response.ok) return response.json()
  throw await responseError(response)
}

type FrameEditorAccess = { focus: () => void; advance: () => void }

export function useBatchDetail(source: BatchReview) {
  const [snapshot, setSnapshot] = useState({ source, review: source })
  if (snapshot.source !== source) setSnapshot({ source, review: source })
  const review = snapshot.source === source ? snapshot.review : source
  const [mark, setMark] = useState<{ frameId: string; note: string; rect: MarkerRect | null; pen: MarkPen }>()
  const [edit, setEdit] = useState<{ frameId: string; id: string }>()
  const [note, setNote] = useState<{ frameId: string; text: string }>()
  const [pending, setPending] = useState<BatchEditorDraft>(null)
  const sending = useRef(false)
  const waiting = review.status === "waiting-user"
  const draft = waiting ? mark ?? edit ?? note ?? pending : null
  const locked = Boolean(draft)
  useReportDraft(locked ? "draft" : null)

  function close() {
    if (sending.current) return
    if (mark) setMark(undefined)
    else if (edit) setEdit(undefined)
    else setNote(undefined)
  }

  function update(change: (current: BatchReview) => BatchReview) {
    setSnapshot((current) => ({ ...current, review: change(current.review) }))
  }

  function replaceFrame(frame: Frame, approved = false) {
    update((current) => ({
      ...current,
      frames: Arr.map(current.frames, (item) => item.id === frame.id ? frame : item),
      markers: approved
        ? current.markers.filter((marker) => marker.frameId !== frame.id || marker.author !== "user")
        : current.markers,
    }))
  }

  async function send(frame: Frame, action: () => Promise<void>) {
    if (sending.current) return
    sending.current = true
    setPending({ frameId: frame.id })
    try {
      await action()
    } catch (error) {
      toast.add({
        title: toastTitle("saveFailed"),
        description: errorText(error),
        type: "error",
      })
    } finally {
      sending.current = false
      setPending(null)
    }
  }

  const reviewId = encodeURIComponent(review.id)
  return {
    review,
    draft: draft ?? null,
    close,
    content: (frame: Frame, access: FrameEditorAccess) => {
      const markerPath = (id: string) => reviewsRoutes.marker
        .replace(":reviewId", reviewId).replace(":markerId", encodeURIComponent(id))
      const framePath = reviewsRoutes.setFrameResult
        .replace(":reviewId", reviewId).replace(":frameId", encodeURIComponent(frame.id))
      const writeResult = async (result: BatchResultRequest) =>
        decodeFrame(await write(framePath, "PATCH", result))
      return (
        <MarkActionsProvider actions={{
          updateMark: (_reviewId, id, change) => {
            void send(frame, async () => {
              const saved = decodeMarker(await write(markerPath(id), "PATCH", change))
              update((current) => ({
                ...current,
                markers: current.markers.map((marker) => marker.id === saved.id ? saved : marker),
              }))
              setEdit(undefined)
              access.focus()
            })
          },
          deleteMark: (_reviewId, id) => {
            if (locked) return
            void send(frame, async () => {
              const deleted = decodeMarker(await write(markerPath(id), "DELETE"))
              update((current) => {
                const markers = current.markers.filter((marker) => marker.id !== deleted.id)
                if (frame.note || markers.some((marker) => marker.frameId === frame.id && marker.author === "user"))
                  return { ...current, markers }
                const unreviewed: Frame = { id: frame.id, page: frame.page, shot: frame.shot }
                return { ...current, markers, frames: Arr.map(current.frames, (item) => item.id === frame.id ? unreviewed : item) }
              })
            })
          },
        }}>
          <FrameDetail
            key={frame.id}
            review={review}
            frame={frame}
            waiting={waiting}
            locked={locked}
            pending={pending !== null}
            mark={mark}
            setMark={setMark}
            editingId={edit?.id}
            setEditingId={(id) => {
              if (!sending.current && !mark && (!edit || id === undefined)) {
                setEdit(id === undefined ? undefined : { frameId: frame.id, id })
                if (id === undefined) access.focus()
              }
            }}
            note={note?.text ?? frame.note ?? ""}
            onText={(text) => {
              setNote(text.trim() === (frame.note ?? "") ? undefined : { frameId: frame.id, text })
            }}
            onCancelMark={() => {
              if (sending.current) return
              setMark(undefined)
              access.focus()
            }}
            onCancelNote={() => {
              if (sending.current) return
              setNote(undefined)
              access.focus()
            }}
            onSaveNote={() => {
              const text = note?.text
              if (!text?.trim()) return
              void send(frame, async () => {
                replaceFrame(await writeResult({ verdict: "change", note: text }))
                setNote(undefined)
              })
            }}
            onSaveMark={() => {
              if (!waiting || !mark?.rect || !mark.note.trim()) return
              const request: SaveMarkRequest = {
                ...mark.rect, ...mark.pen, kind: "batch", author: "user", frameId: frame.id, note: mark.note,
              }
              void send(frame, async () => {
                const saved = decodeMarker(await write(reviewsRoutes.saveMark.replace(":reviewId", reviewId), "POST", request))
                update((current) => ({
                  ...current,
                  markers: upsert(current.markers, saved),
                  frames: Arr.map(current.frames, (item): Frame => item.id === frame.id ? { ...item, verdict: "change" } : item),
                }))
                setMark(undefined)
                access.focus()
              })
            }}
            onOk={(after) => {
              void send(frame, async () => {
                replaceFrame(await writeResult({ verdict: "ok" }), true)
                after()
              })
            }}
            access={access}
          />
        </MarkActionsProvider>
      )
    },
  }
}

type Detail = {
  review: BatchReview
  frame: Frame
  waiting: boolean
  locked: boolean
  pending: boolean
  mark?: { frameId: string; note: string; rect: MarkerRect | null; pen: MarkPen }
  setMark: (mark: Detail["mark"]) => void
  editingId?: string
  setEditingId: (id: string | undefined) => void
  note: string
  onText: (text: string) => void
  onCancelMark: () => void
  onCancelNote: () => void
  onSaveNote: () => void
  onSaveMark: () => void
  onOk: (after: () => void) => void
  access: FrameEditorAccess
}

function FrameDetail({
  review, frame, waiting, locked, pending, mark, setMark, editingId, setEditingId,
  note, onText, onCancelMark, onCancelNote, onSaveNote, onSaveMark, onOk, access,
}: Detail) {
  const { t } = useTranslation("web")
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const attachNote = useCallback((node: HTMLTextAreaElement | null) => {
    noteRef.current = node
    node?.focus({ preventScroll: true })
  }, [])
  const [settledPicture, setSettledPicture] = useState<string>()
  const loading = settledPicture !== frame.shot.src
  const [ask, setAsk] = useState({ open: false, comment: false, marks: 0 })
  const afterQuestion = useRef<() => void>(undefined)
  const closeAsk = () => {
    setAsk((current) => ({ ...current, open: false }))
  }

  function accept() {
    if (!waiting || locked || loading) return
    const marks = markersOfFrame(review, frame.id).filter(marker => marker.author === "user").length
    if (frame.note || marks) setAsk({ open: true, comment: Boolean(frame.note), marks })
    else onOk(access.advance)
  }

  function edit() {
    if (waiting && !loading && !mark && !editingId && !pending)
      setMark({ frameId: frame.id, note: "", rect: null, pen: startPen })
  }

  useScreenKeys({ [config.keys.accept]: accept, [config.keys.edit]: edit })
  const pen = mark?.pen ?? startPen
  return (
    <div data-frame-id={frame.id} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2>{frame.page} · <PixelWidth width={frame.shot.width} /></h2>
        <Verdict frame={frame} />
      </div>
      <fieldset disabled={pending} className="contents">
        <FramePicture
          review={review}
          frame={frame}
          editing={waiting && Boolean(mark)}
          pen={pen}
          draft={waiting && mark?.rect ? { ...mark.rect, ...pen } : null}
          markEditing={{
            editingId,
            setEditingId: (value) => {
              setEditingId(typeof value === "function" ? value(editingId) : value)
            },
          }}
          onDraw={(rect) => {
            if (!waiting || !mark || pending) return
            if (rect) setMark({ ...mark, rect })
            noteRef.current?.focus()
          }}
          onPictureSettled={() => { setSettledPicture(frame.shot.src) }}
          buttons={
            <>
              <Button className="cursor-pointer" disabled={loading || locked} onClick={accept}>
                <Check aria-hidden="true" data-icon="inline-start" />
                {t("editors.batch.ok")} <Kbd data-icon="inline-end" className="translate-x-0.5">{config.keys.accept.toUpperCase()}</Kbd>
              </Button>
              <Button
                variant="outline"
                className="cursor-pointer shadow-xs inset-ring inset-ring-input"
                disabled={Boolean(loading || mark || editingId || pending)}
                onClick={edit}
              >
                <Pencil aria-hidden="true" data-icon="inline-start" />
                {t("editors.batch.change")} <Kbd data-icon="inline-end" className="translate-x-0.5">{config.keys.edit.toUpperCase()}</Kbd>
              </Button>
            </>
          }
          form={waiting && mark && (
            <PictureMarkForm
              hint={mark.rect ? undefined : t("editors.batch.draw")}
              noteRef={attachNote}
              note={mark.note}
              setNote={(text) => {
                setMark({ ...mark, note: text })
              }}
              color={pen.color}
              setColor={(color) => {
                setMark({ ...mark, pen: { ...pen, color } })
              }}
              shape={pen.shape}
              setShape={(shape) => {
                setMark({ ...mark, pen: { ...pen, shape } })
              }}
              canSave={mark.rect !== null}
              disabled={pending}
              onSave={onSaveMark}
              onCancel={onCancelMark}
            />
          )}
        />
      </fieldset>
      <FrameComment
        saved={frame.note ?? ""}
        text={note}
        waiting={waiting}
        disabled={pending}
        onText={onText}
        onSave={onSaveNote}
        onCancel={onCancelNote}
      />
      <OkQuestion
        {...ask}
        pending={pending}
        focusAfter={() => {
          const advance = afterQuestion.current
          afterQuestion.current = undefined
          if (advance) advance()
          else access.focus()
        }}
        onClose={closeAsk}
        onConfirm={() => {
          onOk(() => {
            afterQuestion.current = access.advance
            closeAsk()
          })
        }}
      />
    </div>
  )
}
