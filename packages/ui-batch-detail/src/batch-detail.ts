import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html, HtmlSubscription } from "effect/ui/html"
import { MarkColor, MarkShape } from "@easter-review-desk/domain-schemas/mark"
import { Batch } from "@easter-review-desk/domain-schemas/review"
import { Frame } from "@easter-review-desk/domain-schemas/media"
import {
  markersOfFrame,
  type BatchReview
} from "@easter-review-desk/review-state/lib/batch-view"
import { defaultMarkColor } from "@easter-review-desk/review-state/lib/mark-colors"
import { pictureMarks } from "@easter-review-desk/review-state/lib/mark-view"
import { Button } from "@easter-review-desk/ui-button/button"
import { Verdict } from "@easter-review-desk/ui-batch-parts/batch-parts"
import { FrameComment, FrameCommentLabels } from "@easter-review-desk/ui-frame-comment/frame-comment"
import { FramePicture, FramePictureLabels } from "@easter-review-desk/ui-frame-picture/frame-picture"
import { Kbd } from "@easter-review-desk/ui-kbd/kbd"
import { MarkChange } from "@easter-review-desk/ui-mark-editor/mark-editor"
import { OkQuestion, OkQuestionLabels } from "@easter-review-desk/ui-ok-question/ok-question"
import { PictureMarkForm } from "@easter-review-desk/ui-picture-mark-form/picture-mark-form"
import { PictureMarkListLabels } from "@easter-review-desk/ui-picture-mark-list/picture-mark-list"
import { MarkPen, MarkerRect } from "@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay"
import { PixelWidth } from "@easter-review-desk/ui-pixel-width/pixel-width"

const CHECK_ICON_CLASS = "lucide lucide-check"
const PENCIL_ICON_CLASS = "lucide lucide-pencil"
const MARK_FORM_PREFIX = "mark-form-"

const CLASSES = {
  root: "review-desk-batch-detail",
  header: "review-desk-batch-detail-header",
  heading: "review-desk-batch-detail-heading",
  fields: "review-desk-batch-detail-fields",
  ok: "review-desk-batch-detail-ok",
  change: "review-desk-batch-detail-change",
  key: "review-desk-batch-detail-key"
} as const

const ICON_ATTRIBUTES = {
  xmlns: "http://www.w3.org/2000/svg",
  width: "24",
  height: "24",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true",
  "data-icon": "inline-start"
} as const

const CHECK_PATH = "M20 6 9 17l-5-5"
const PENCIL_OUTLINE_PATH =
  "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"
const PENCIL_HANDLE_PATH = "m15 5 4 4"

const START_PEN: MarkPen = { color: defaultMarkColor, shape: "rect" }

const ACCEPT_IDLE = "idle" as const
const ACCEPT_DIRECT = "direct" as const
const ACCEPT_QUESTION = "question" as const

const CheckIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(CHECK_ICON_CLASS)
    .attrs(ICON_ATTRIBUTES)
    .children(h.path.attr("d", CHECK_PATH))

const PencilIcon = <Msg>(h: Html.H<Msg>) =>
  h.svg
    .class(PENCIL_ICON_CLASS)
    .attrs(ICON_ATTRIBUTES)
    .children(
      h.path.attr("d", PENCIL_OUTLINE_PATH),
      h.path.attr("d", PENCIL_HANDLE_PATH)
    )

/**
 * The mark draft of one frame of a batch review. The parent owns it and
 * passes it back through `mark`; `rect` is null until a box is drawn.
 */
export const BatchDetailMark = Schema.Struct({
  frameId: Schema.String,
  note: Schema.String,
  rect: Schema.NullOr(MarkerRect),
  pen: MarkPen
})
export type BatchDetailMark = typeof BatchDetailMark.Type

/**
 * The mark edit draft of one frame of a batch review. The parent owns the
 * edited mark id and passes the draft back through `edit`.
 */
export const BatchDetailEdit = Schema.Struct({
  frameId: Schema.String,
  id: Schema.String
})
export type BatchDetailEdit = typeof BatchDetailEdit.Type

/**
 * The note draft of one frame of a batch review. The parent owns the text and
 * passes the draft back through `note`.
 */
export const BatchDetailNote = Schema.Struct({
  frameId: Schema.String,
  text: Schema.String
})
export type BatchDetailNote = typeof BatchDetailNote.Type

/**
 * The fixed localized texts of the confirmation question. The count-bearing
 * questions are built with the caller's formatters.
 */
export const BatchDetailQuestionLabels = Schema.Struct({
  clearComment: Schema.NonEmptyString,
  clearHint: Schema.NonEmptyString,
  cancel: Schema.NonEmptyString,
  confirm: Schema.NonEmptyString
})
export type BatchDetailQuestionLabels = typeof BatchDetailQuestionLabels.Type

/**
 * Every fixed localized text the caller supplies to the batch detail. The
 * package carries no translations.
 */
export const BatchDetailLabels = Schema.Struct({
  ok: Schema.NonEmptyString,
  change: Schema.NonEmptyString,
  needsChange: Schema.NonEmptyString,
  markNote: Schema.NonEmptyString,
  drawHint: Schema.NonEmptyString,
  comment: FrameCommentLabels,
  markList: PictureMarkListLabels,
  question: BatchDetailQuestionLabels
})
export type BatchDetailLabels = typeof BatchDetailLabels.Type

/**
 * The edits and requests one frame detail reports to its parent. The parent
 * stores the controlled drafts, performs the network writes and keeps the
 * review snapshot; the detail starts no request.
 */
export const BatchDetailEvents = UiSchema.TaggedEnum({
  ChangedMark: { mark: Schema.NullOr(BatchDetailMark) },
  ChangedEdit: { edit: Schema.NullOr(BatchDetailEdit) },
  ChangedNote: { note: Schema.NullOr(BatchDetailNote) },
  RequestedFocusDetail: {},
  RequestedAdvance: { frameId: Schema.String },
  RequestedSaveNote: {
    frameId: Schema.String,
    note: Schema.String
  },
  RequestedSaveMark: {
    frameId: Schema.String,
    note: Schema.String,
    rect: MarkerRect,
    pen: MarkPen
  },
  RequestedUpdateMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String,
    change: MarkChange
  },
  RequestedDeleteMark: {
    reviewId: Schema.String,
    frameId: Schema.String,
    markerId: Schema.String
  },
  RequestedAccept: { frameId: Schema.String }
})
export type BatchDetailEvents = typeof BatchDetailEvents.Type

const BatchDetailMessage = UiSchema.TaggedEnum({
  ResetFrame: {},
  FrameAccepted: {},
  PendingFinished: {},
  PressedAccept: {},
  PressedEdit: {},
  PressedEscape: {},
  FinishedDraw: { rect: Schema.NullOr(MarkerRect) },
  PictureSettled: {},
  EditMarkRequested: { id: Schema.String },
  EditMarkCancelled: {},
  DeleteMarkRequested: { markerId: Schema.String },
  UpdateMarkRequested: {
    markerId: Schema.String,
    change: MarkChange
  },
  NoteTextChanged: { text: Schema.String },
  NoteSaveRequested: {},
  NoteCancelRequested: {},
  MarkNoteChanged: { note: Schema.String },
  MarkColorChanged: { color: MarkColor },
  MarkShapeChanged: { shape: MarkShape },
  MarkSaveRequested: {},
  MarkCancelRequested: {},
  QuestionCancelled: {},
  QuestionConfirmed: {},
  QuestionSettled: { open: Schema.Boolean }
})

const BatchDetailQuestion = Schema.Struct({
  open: Schema.Boolean,
  comment: Schema.Boolean,
  marks: Schema.Number
})

const BatchDetailAccept = Schema.Literals([
  ACCEPT_IDLE,
  ACCEPT_DIRECT,
  ACCEPT_QUESTION
])

const BatchDetailModel = Schema.Struct({
  settledPicture: Schema.NullOr(Schema.String),
  question: BatchDetailQuestion,
  questionCloseExpected: Schema.Boolean,
  afterQuestion: Schema.Boolean,
  accept: BatchDetailAccept,
  noteFocus: Schema.Number
})
type BatchDetailModel = typeof BatchDetailModel.Type

const BatchDetailShellProps = Schema.Struct({
  review: Batch,
  frame: Frame,
  mark: Schema.NullOr(BatchDetailMark),
  edit: Schema.NullOr(BatchDetailEdit),
  note: Schema.NullOr(BatchDetailNote),
  pending: Schema.Boolean,
  acceptKey: Schema.String,
  editKey: Schema.String,
  cancelKey: Schema.String,
  widthLabel: Schema.String,
  labels: BatchDetailLabels,
  pictureLabels: FramePictureLabels,
  questionLabels: OkQuestionLabels
})
type BatchDetailShellProps = typeof BatchDetailShellProps.Type

const initialModel = (): BatchDetailModel => ({
  settledPicture: null,
  question: { open: false, comment: false, marks: 0 },
  questionCloseExpected: false,
  afterQuestion: false,
  accept: ACCEPT_IDLE,
  noteFocus: 0
})

const isWaiting = (review: typeof Batch.Type): boolean => review.status === "waiting-user"

const effectiveDraft = (props: BatchDetailShellProps): boolean =>
  isWaiting(props.review) &&
  (props.mark !== null || props.edit !== null || props.note !== null || props.pending)

const isLocked = (props: BatchDetailShellProps): boolean =>
  effectiveDraft(props)

const isLoading = (
  props: BatchDetailShellProps,
  model: BatchDetailModel
): boolean => model.settledPicture !== props.frame.shot.src

const userMarkCount = (review: typeof Batch.Type, frameId: string): number =>
  markersOfFrame(review, frameId).filter((marker) => marker.author === "user")
    .length

const isAcceptedFrame = (review: typeof Batch.Type, frame: Frame): boolean =>
  frame.verdict === "ok" &&
  !frame.note &&
  markersOfFrame(review, frame.id).every((marker) => marker.author !== "user")

const keyPasses = (payload: Html.KeyPayload): boolean => {
  if (payload.repeat || payload.meta) return false
  if (payload.alt) return /^[^\p{L}\p{Nd}]$/u.test(payload.key)
  return !payload.ctrl
}

const BatchDetailShell = Html.component({
  name: "BatchDetail",
  props: BatchDetailShellProps,
  model: BatchDetailModel,
  message: BatchDetailMessage,
  events: BatchDetailEvents,
  restore: false
}).make({
  init: () => initialModel(),
  onPropsChange: (props, previous) => {
    if (props.frame.id !== previous.frame.id) {
      return BatchDetailMessage.ResetFrame()
    }
    if (
      !isAcceptedFrame(previous.review, previous.frame) &&
      isAcceptedFrame(props.review, props.frame)
    ) {
      return BatchDetailMessage.FrameAccepted()
    }
    if (previous.pending && !props.pending) {
      return BatchDetailMessage.PendingFinished()
    }
    return undefined
  },
  update: {
    ResetFrame: () => initialModel(),
    FrameAccepted: ($) => {
      if ($.model.accept === ACCEPT_DIRECT) {
        return $.evolve({ accept: ACCEPT_IDLE }).emit(
          BatchDetailEvents.RequestedAdvance({ frameId: $.props.frame.id })
        )
      }
      if ($.model.accept === ACCEPT_QUESTION) {
        return $.evolve({
          accept: ACCEPT_IDLE,
          afterQuestion: true,
          question: { ...$.model.question, open: false }
        })
      }
      return $.model
    },
    PendingFinished: ($) => {
      const mode = $.model.accept
      if (mode === ACCEPT_IDLE) return $.model
      if (!isAcceptedFrame($.props.review, $.props.frame)) {
        return $.evolve({ accept: ACCEPT_IDLE })
      }
      if (mode === ACCEPT_DIRECT) {
        return $.evolve({ accept: ACCEPT_IDLE }).emit(
          BatchDetailEvents.RequestedAdvance({ frameId: $.props.frame.id })
        )
      }
      return $.evolve({
        accept: ACCEPT_IDLE,
        afterQuestion: true,
        question: { ...$.model.question, open: false }
      })
    },
    PressedAccept: ($) => {
      const props = $.props
      if (
        !isWaiting(props.review) ||
        isLocked(props) ||
        isLoading(props, $.model)
      ) {
        return $.model
      }
      const marks = userMarkCount(props.review, props.frame.id)
      if (props.frame.note || marks > 0) {
        return $.evolve({
          question: {
            open: true,
            comment: Boolean(props.frame.note),
            marks
          },
          questionCloseExpected: true
        })
      }
      return $.evolve({ accept: ACCEPT_DIRECT }).emit(
        BatchDetailEvents.RequestedAccept({ frameId: props.frame.id })
      )
    },
    PressedEdit: ($) => {
      const props = $.props
      if (
        !isWaiting(props.review) ||
        isLoading(props, $.model) ||
        props.mark !== null ||
        props.edit !== null ||
        props.pending
      ) {
        return $.model
      }
      return $.emit(
        BatchDetailEvents.ChangedMark({
          mark: {
            frameId: props.frame.id,
            note: "",
            rect: null,
            pen: START_PEN
          }
        })
      )
    },
    PressedEscape: ($) => {
      const props = $.props
      if (!effectiveDraft(props)) return $.model
      const events: Array<BatchDetailEvents> = []
      if (!props.pending) {
        if (props.mark !== null) {
          events.push(BatchDetailEvents.ChangedMark({ mark: null }))
        } else if (props.edit !== null) {
          events.push(BatchDetailEvents.ChangedEdit({ edit: null }))
        } else if (props.note !== null) {
          events.push(BatchDetailEvents.ChangedNote({ note: null }))
        }
      }
      events.push(BatchDetailEvents.RequestedFocusDetail())
      return $.emit(...events)
    },
    FinishedDraw: ($, { rect }) => {
      const props = $.props
      const mark = props.mark
      if (
        !isWaiting(props.review) ||
        mark === null ||
        props.pending
      ) {
        return $.model
      }
      const next = $.evolve({ noteFocus: $.model.noteFocus + 1 })
      return rect === null
        ? next
        : next.emit(
            BatchDetailEvents.ChangedMark({ mark: { ...mark, rect } })
          )
    },
    PictureSettled: ($) =>
      $.evolve({ settledPicture: $.props.frame.shot.src }),
    EditMarkRequested: ($, { id }) => {
      const props = $.props
      if (
        !isWaiting(props.review) ||
        props.pending ||
        props.mark !== null
      ) {
        return $.model
      }
      return $.emit(
        BatchDetailEvents.ChangedEdit({
          edit: { frameId: props.frame.id, id }
        })
      )
    },
    EditMarkCancelled: ($) => {
      const props = $.props
      if (props.pending || props.mark !== null) return $.model
      return $.emit(
        BatchDetailEvents.ChangedEdit({ edit: null }),
        BatchDetailEvents.RequestedFocusDetail()
      )
    },
    DeleteMarkRequested: ($, { markerId }) => {
      const props = $.props
      if (isLocked(props)) return $.model
      return $.emit(
        BatchDetailEvents.RequestedDeleteMark({
          reviewId: props.review.id,
          frameId: props.frame.id,
          markerId
        })
      )
    },
    UpdateMarkRequested: ($, { markerId, change }) => {
      const props = $.props
      if (props.pending) return $.model
      return $.emit(
        BatchDetailEvents.RequestedUpdateMark({
          reviewId: props.review.id,
          frameId: props.frame.id,
          markerId,
          change
        })
      )
    },
    NoteTextChanged: ($, { text }) => {
      const props = $.props
      const note =
        text.trim() === (props.frame.note ?? "")
          ? null
          : { frameId: props.frame.id, text }
      return $.emit(BatchDetailEvents.ChangedNote({ note }))
    },
    NoteSaveRequested: ($) => {
      const props = $.props
      const text = props.note?.text
      if (props.pending || !text?.trim()) return $.model
      return $.emit(
        BatchDetailEvents.RequestedSaveNote({
          frameId: props.frame.id,
          note: text
        })
      )
    },
    NoteCancelRequested: ($) => {
      if ($.props.pending) return $.model
      return $.emit(
        BatchDetailEvents.ChangedNote({ note: null }),
        BatchDetailEvents.RequestedFocusDetail()
      )
    },
    MarkNoteChanged: ($, { note }) => {
      const mark = $.props.mark
      if (mark === null) return $.model
      return $.emit(
        BatchDetailEvents.ChangedMark({ mark: { ...mark, note } })
      )
    },
    MarkColorChanged: ($, { color }) => {
      const mark = $.props.mark
      if (mark === null) return $.model
      return $.emit(
        BatchDetailEvents.ChangedMark({
          mark: { ...mark, pen: { ...mark.pen, color } }
        })
      )
    },
    MarkShapeChanged: ($, { shape }) => {
      const mark = $.props.mark
      if (mark === null) return $.model
      return $.emit(
        BatchDetailEvents.ChangedMark({
          mark: { ...mark, pen: { ...mark.pen, shape } }
        })
      )
    },
    MarkSaveRequested: ($) => {
      const props = $.props
      const mark = props.mark
      if (
        !isWaiting(props.review) ||
        props.pending ||
        mark === null ||
        mark.rect === null ||
        !mark.note.trim()
      ) {
        return $.model
      }
      return $.emit(
        BatchDetailEvents.RequestedSaveMark({
          frameId: props.frame.id,
          note: mark.note,
          rect: mark.rect,
          pen: mark.pen
        })
      )
    },
    MarkCancelRequested: ($) => {
      if ($.props.pending) return $.model
      return $.emit(
        BatchDetailEvents.ChangedMark({ mark: null }),
        BatchDetailEvents.RequestedFocusDetail()
      )
    },
    QuestionCancelled: ($) => {
      if (!$.model.question.open) return $.model
      return $.evolve({
        question: { ...$.model.question, open: false }
      })
    },
    QuestionConfirmed: ($) => {
      if ($.props.pending || !$.model.question.open) return $.model
      return $.evolve({ accept: ACCEPT_QUESTION }).emit(
        BatchDetailEvents.RequestedAccept({ frameId: $.props.frame.id })
      )
    },
    QuestionSettled: ($, { open }) => {
      if (open || !$.model.questionCloseExpected) return $.model
      const after = $.model.afterQuestion
      return $.evolve({
        questionCloseExpected: false,
        afterQuestion: false,
        question: { ...$.model.question, open: false }
      }).emit(
        after
          ? BatchDetailEvents.RequestedAdvance({ frameId: $.props.frame.id })
          : BatchDetailEvents.RequestedFocusDetail()
      )
    }
  },
  subscriptions: ({ props }) => [
    HtmlSubscription.onDocument(
      "keydown",
      (payload) => {
        if (payload.defaultPrevented || payload.modal || payload.editable) {
          return undefined
        }
        if (!keyPasses(payload)) return undefined
        const key = payload.key.toLowerCase()
        if (key === props.acceptKey.toLowerCase()) {
          return BatchDetailMessage.PressedAccept()
        }
        if (key === props.editKey.toLowerCase()) {
          return BatchDetailMessage.PressedEdit()
        }
        if (key === "escape" && effectiveDraft(props)) {
          return BatchDetailMessage.PressedEscape()
        }
        return undefined
      },
      { preventDefault: true }
    )
  ],
  view: (h, model) => {
    const props = h.props
    const review = props.review
    const frame = props.frame
    const waiting = isWaiting(review)
    const mark = props.mark
    const edit = props.edit
    const note = props.note
    const loading = isLoading(props, model)
    const locked = isLocked(props)
    const pen = mark === null ? START_PEN : mark.pen
    const noteText = note?.text ?? frame.note ?? ""
    const markForm =
      waiting && mark !== null
        ? PictureMarkForm(h, {
            key: MARK_FORM_PREFIX + frame.id + "-" + String(model.noteFocus),
            props: {
              label: props.labels.markNote,
              ...(mark.rect === null ? { hint: props.labels.drawHint } : {}),
              note: mark.note,
              colorPicker: {
                color: pen.color,
                label: props.labels.markList.color,
                names: props.labels.markList.colorNames
              },
              shapePicker: {
                shape: pen.shape,
                label: props.labels.markList.shape,
                names: props.labels.markList.shapeNames
              },
              saveLabel: props.labels.markList.save,
              cancelLabel: props.labels.markList.cancel,
              cancelKey: props.cancelKey,
              canSave: mark.rect !== null,
              disabled: props.pending,
              focusNote: "end"
            },
            onEmit: {
              ChangedNote: ({ note: nextNote }) =>
                BatchDetailMessage.MarkNoteChanged({ note: nextNote }),
              ChangedColor: ({ color }) =>
                BatchDetailMessage.MarkColorChanged({ color }),
              ChangedShape: ({ shape }) =>
                BatchDetailMessage.MarkShapeChanged({ shape }),
              RequestedSave: () => BatchDetailMessage.MarkSaveRequested(),
              RequestedCancel: () =>
                BatchDetailMessage.MarkCancelRequested()
            }
          })
        : undefined
    return h.div
      .class(CLASSES.root)
      .attr("data-frame-id", frame.id)
      .children(
        h.div.class(CLASSES.header).children(
          h.h2.class(CLASSES.heading).children(
            h.span.children(frame.page),
            " · ",
            ...PixelWidth(h, props.widthLabel).map(part => h.span.children(part))
          ),
          Verdict(h, {
            frame,
            labels: {
              ok: props.labels.ok,
              needsChange: props.labels.needsChange
            }
          })
        ),
        h.fieldset
          .class(CLASSES.fields)
          .attr("disabled", props.pending ? "" : undefined)
          .children(
            FramePicture(h, {
              props: {
                review,
                frame,
                editing: waiting && mark !== null,
                pen,
                draft:
                  waiting && mark !== null && mark.rect !== null
                    ? { ...mark.rect, ...pen }
                    : null,
                editingId: edit === null ? null : edit.id,
                labels: props.pictureLabels,
                cancelKey: props.cancelKey
              },
              onEmit: {
                FinishedDraw: ({ rect }) =>
                  BatchDetailMessage.FinishedDraw({ rect }),
                PictureSettled: () =>
                  BatchDetailMessage.PictureSettled(),
                RequestedEdit: ({ id }) =>
                  BatchDetailMessage.EditMarkRequested({ id }),
                RequestedCancelEdit: () =>
                  BatchDetailMessage.EditMarkCancelled(),
                RequestedDelete: ({ markerId }) =>
                  BatchDetailMessage.DeleteMarkRequested({ markerId }),
                RequestedSave: ({ markerId, change }) =>
                  BatchDetailMessage.UpdateMarkRequested({
                    markerId,
                    change
                  })
              },
              slots: {
                buttons: [
                  Button(h, {
                    props: { disabled: loading || locked },
                    onPress: BatchDetailMessage.PressedAccept()
                  })
                    .attr("data-slot", "button")
                    .class(CLASSES.ok)
                    .children(
                      CheckIcon(h),
                      props.labels.ok,
                      " ",
                      Kbd(h)
                        .attr("data-icon", "inline-end")
                        .class(CLASSES.key)
                        .children(props.acceptKey.toUpperCase())
                    ),
                  Button(h, {
                    variant: "outline",
                    props: {
                      disabled:
                        loading ||
                        mark !== null ||
                        edit !== null ||
                        props.pending
                    },
                    onPress: BatchDetailMessage.PressedEdit()
                  })
                    .attr("data-slot", "button")
                    .class(CLASSES.change)
                    .children(
                      PencilIcon(h),
                      props.labels.change,
                      " ",
                      Kbd(h)
                        .attr("data-icon", "inline-end")
                        .class(CLASSES.key)
                        .children(props.editKey.toUpperCase())
                    )
                ],
                form: markForm
              }
            })
          ),
        FrameComment(h, {
          props: {
            saved: frame.note ?? "",
            text: noteText,
            waiting,
            disabled: props.pending,
            labels: props.labels.comment,
            cancelKey: props.cancelKey
          },
          onEmit: {
            ChangedText: ({ text }) =>
              BatchDetailMessage.NoteTextChanged({ text }),
            RequestedSave: () => BatchDetailMessage.NoteSaveRequested(),
            RequestedCancel: () => BatchDetailMessage.NoteCancelRequested()
          }
        }),
        OkQuestion(h, {
          props: {
            open: model.question.open,
            comment: model.question.comment,
            marks: model.question.marks,
            pending: props.pending,
            labels: props.questionLabels
          },
          onEmit: {
            Cancelled: () => BatchDetailMessage.QuestionCancelled(),
            Confirmed: () => BatchDetailMessage.QuestionConfirmed(),
            Settled: ({ open }) =>
              BatchDetailMessage.QuestionSettled({ open })
          }
        })
      )
  }
})

/**
 * The options of the detailed frame view. The caller supplies the current
 * review snapshot, the displayed frame, the controlled mark, edit and note
 * drafts, whether a write is in flight, the configured keys, every localized
 * label and formatter, and the optional typed event handler. The parent owns
 * all drafts, the review snapshot, the network writes, the notifications and
 * the focus target; the view reports edits and requests as
 * `BatchDetailEvents`.
 */
export interface BatchDetailOptions<Msg> {
  readonly key?: string | undefined
  readonly review: BatchReview
  readonly frame: Frame
  readonly mark?: BatchDetailMark | null | undefined
  readonly edit?: BatchDetailEdit | null | undefined
  readonly note?: BatchDetailNote | null | undefined
  readonly pending?: boolean | undefined
  readonly acceptKey: string
  readonly editKey: string
  readonly cancelKey: string
  readonly labels: BatchDetailLabels
  readonly formatWidth: (width: number) => string
  readonly formatFrameLabel: (page: string, width: number) => string
  readonly formatMarkTarget: (n: number, label: string) => string
  readonly formatMarkText: (n: number) => string
  readonly formatMarkEditLabel: (n: number) => string
  readonly formatMarkDeleteLabel: (n: number) => string
  readonly formatClearBoth: (count: number) => string
  readonly formatClearMarks: (count: number) => string
  readonly onEmit?:
    | View.Child.Options<
      BatchDetailShellProps,
      BatchDetailEvents,
      NoInfer<Msg>
    >["onEmit"]
    | undefined
}

/**
 * The detailed view of one frame of a batch review: the page heading and
 * verdict, the picture with its mark overlay and list, the accept and change
 * buttons with their key hints, the mark form, the frame comment and the
 * acceptance confirmation. It composes the shared `FramePicture`,
 * `FrameComment`, `OkQuestion`, `PictureMarkForm`, `Verdict`, `Button`,
 * `Kbd` and `PixelWidth` entries and reports every edit and request through
 * `onEmit`.
 */
export const BatchDetail = <Msg>(
  h: Html.H<Msg>,
  options: BatchDetailOptions<Msg>
) => {
  const { review, frame } = options
  const frameMarkers = markersOfFrame(review, frame.id)
  const frameLabel = options.formatFrameLabel(
    frame.page,
    frame.shot.width
  )
  const pictureLabels: FramePictureLabels = {
    picture: frameLabel,
    list: options.labels.markList,
    marks: pictureMarks(frameMarkers).map((marker) => ({
      id: marker.id,
      name: options.formatMarkTarget(marker.n, frameLabel),
      row: {
        note: options.formatMarkText(marker.n),
        edit: options.formatMarkEditLabel(marker.n),
        delete: options.formatMarkDeleteLabel(marker.n)
      }
    }))
  }
  const userMarks = frameMarkers.filter(
    (marker) => marker.author === "user"
  ).length
  const questionLabels: OkQuestionLabels = {
    clearComment: options.labels.question.clearComment,
    clearBoth: options.formatClearBoth(userMarks),
    clearMarks: options.formatClearMarks(userMarks),
    clearHint: options.labels.question.clearHint,
    cancel: options.labels.question.cancel,
    confirm: options.labels.question.confirm
  }
  const props: BatchDetailShellProps = {
    review,
    frame,
    mark: options.mark ?? null,
    edit: options.edit ?? null,
    note: options.note ?? null,
    pending: options.pending === true,
    acceptKey: options.acceptKey,
    editKey: options.editKey,
    cancelKey: options.cancelKey,
    widthLabel: options.formatWidth(frame.shot.width),
    labels: options.labels,
    pictureLabels,
    questionLabels
  }
  return BatchDetailShell(h, {
    ...(options.key === undefined ? {} : { key: options.key }),
    props,
    ...(options.onEmit === undefined ? {} : { onEmit: options.onEmit })
  })
}
