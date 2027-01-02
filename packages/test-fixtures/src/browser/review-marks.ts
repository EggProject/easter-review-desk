import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { Marker } from "@easter-review-desk/domain-schemas/mark"
import { createTranslations } from "@easter-review-desk/i18n/runtime"
import { config as reviewConfig } from "@easter-review-desk/review-state/config"
import { PixelWidth } from "@easter-review-desk/ui-pixel-width/pixel-width"
import { PictureMarkList } from "@easter-review-desk/ui-picture-mark-list/picture-mark-list"
import {
  MarkerRect,
  PictureMarkDraft,
  PictureMarkOverlay
} from "@easter-review-desk/ui-picture-mark-overlay/picture-mark-overlay"
import { Toggle } from "@easter-review-desk/ui-toggle/toggle"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { BrowserHost, Html } from "effect/ui/html"
import {
  applyMarkChange,
  MarkSampleChange,
  MarkSampleLabels,
  SAMPLE_DRAFT,
  SAMPLE_MARKERS,
  SAMPLE_REVIEW_ID,
  sampleMarkLabels,
  sampleRowLabels
} from "./review-marks-samples.ts"

const MarksExampleMessage = UiSchema.TaggedEnum({
  SelectedMark: { id: Schema.String },
  ToggledDrawing: { pressed: Schema.Boolean },
  FinishedDrag: { rect: Schema.NullOr(MarkerRect) },
  DeleteMark: { reviewId: Schema.String, markerId: Schema.String },
  SaveMark: {
    reviewId: Schema.String,
    markerId: Schema.String,
    change: MarkSampleChange
  }
})

const MarksExampleModel = Schema.Struct({
  marks: Schema.Array(Marker),
  selectedId: Schema.NullOr(Schema.String),
  drawing: Schema.Boolean,
  draft: PictureMarkDraft
})

/**
 * The Effect UI variant of the mark sample. It shows the picture mark overlay,
 * the pixel width and the picture mark list at once, keeps the marks,
 * selection, drawing mode and draft in its model, and lets the shared list
 * open its editor for the user mark.
 */
const MarksExample = Html.component({
  name: "MarksExample",
  props: MarkSampleLabels,
  model: MarksExampleModel,
  message: MarksExampleMessage
}).make({
  init: () => ({
    marks: [...SAMPLE_MARKERS],
    selectedId: null,
    drawing: false,
    draft: { ...SAMPLE_DRAFT }
  }),
  update: {
    SelectedMark: ($, { id }) => $.evolve({ selectedId: id }),
    ToggledDrawing: ($, { pressed }) => $.evolve({ drawing: pressed }),
    FinishedDrag: ($, { rect }) =>
      rect === null
        ? $.model
        : $.evolve({
            draft: {
              ...rect,
              color: SAMPLE_DRAFT.color,
              shape: SAMPLE_DRAFT.shape
            }
          }),
    DeleteMark: ($, { markerId }) =>
      $.evolve({
        marks: $.model.marks.filter((marker) => marker.id !== markerId)
      }),
    SaveMark: ($, { markerId, change }) =>
      $.evolve({
        marks: $.model.marks.map((marker) =>
          marker.id === markerId ? applyMarkChange(marker, change) : marker
        )
      })
  },
  view: (h, model) => {
    const labels = h.props
    const rows = model.marks.map((marker) => ({
      marker,
      labels: sampleRowLabels(labels, marker)
    }))
    return h.main.class("control-examples").children(
      h.div.class("control-example-group").children(
        h.div.attr("data-example", "picture-mark-overlay").children(
          h.div.class("control-example-picture").children(
            PictureMarkOverlay(h, {
              props: {
                marks: model.marks,
                names: labels.names,
                draft: model.draft,
                drawing: model.drawing,
                selectable: true,
                ...(model.selectedId === null
                  ? {}
                  : { selectedId: model.selectedId })
              },
              onEmit: {
                SelectedMark: ({ id }) =>
                  MarksExampleMessage.SelectedMark({ id }),
                FinishedDrag: ({ rect }) =>
                  MarksExampleMessage.FinishedDrag({ rect })
              }
            })
          ),
          h.div.class("control-example-line").children(
            h.span
              .attr("data-example", "pixel-width")
              .children(PixelWidth(h, labels.pixels)),
            Toggle(h, {
              props: { pressed: model.drawing },
              onToggle: ({ pressed }) =>
                MarksExampleMessage.ToggledDrawing({ pressed }),
              variant: "outline"
            }).children(labels.draw)
          )
        ),
        h.div.attr("data-example", "picture-mark-list").children(
          PictureMarkList(h, {
            props: {
              rows,
              reviewId: SAMPLE_REVIEW_ID,
              labels: labels.list,
              cancelKey: reviewConfig.keys.cancel,
              ...(model.selectedId === null
                ? {}
                : { selectedId: model.selectedId })
            },
            onEmit: (event) => {
              switch (event._tag) {
                case "SelectedMark":
                  return MarksExampleMessage.SelectedMark({ id: event.id })
                case "RequestedDelete":
                  return MarksExampleMessage.DeleteMark({
                    reviewId: event.reviewId,
                    markerId: event.markerId
                  })
                case "RequestedSave":
                  return MarksExampleMessage.SaveMark({
                    reviewId: event.reviewId,
                    markerId: event.markerId,
                    change: event.change
                  })
                default:
                  return undefined
              }
            }
          })
        )
      )
    )
  }
})

/**
 * Mounts the Effect UI mark sample without running it. The caller runs the
 * returned host application the same way as the other shared control mounts.
 */
export async function marksExample(language: Language, root: HTMLElement) {
  const translations = await createTranslations(language)
  const translate = translations.getFixedT(language, "web")
  const labels = sampleMarkLabels(translate)
  document.documentElement.lang = language
  return BrowserHost.mount(MarksExample, labels, root)
}
