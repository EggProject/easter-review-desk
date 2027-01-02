import type { TFunction } from "@easter-review-desk/translations/translations"
import { MarkColor, MarkShape } from "@easter-review-desk/domain-schemas/mark"
import { Schema } from "effect"

export const MarkSampleColorNames = Schema.Struct({
  red: Schema.String,
  blue: Schema.String,
  green: Schema.String,
  yellow: Schema.String,
  purple: Schema.String,
})

export type MarkSampleColorNames = typeof MarkSampleColorNames.Type

export const MarkSampleShapeNames = Schema.Struct({
  rect: Schema.String,
  ellipse: Schema.String,
})

export type MarkSampleShapeNames = typeof MarkSampleShapeNames.Type

export const MarkSampleListLabels = Schema.Struct({
  title: Schema.String,
  empty: Schema.String,
  agent: Schema.String,
  user: Schema.String,
  edit: Schema.String,
  delete: Schema.String,
  color: Schema.String,
  colorNames: MarkSampleColorNames,
  shape: Schema.String,
  shapeNames: MarkSampleShapeNames,
  save: Schema.String,
  cancel: Schema.String,
})

export type MarkSampleListLabels = typeof MarkSampleListLabels.Type

export const MarkSampleName = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
})

export type MarkSampleName = typeof MarkSampleName.Type

export const MarkSampleRow = Schema.Struct({
  id: Schema.String,
  note: Schema.String,
  edit: Schema.String,
  delete: Schema.String,
})

export type MarkSampleRow = typeof MarkSampleRow.Type

export const MarkSampleRowLabel = Schema.Struct({
  note: Schema.String,
  edit: Schema.String,
  delete: Schema.String,
})

export type MarkSampleRowLabel = typeof MarkSampleRowLabel.Type

export const MarkSampleChange = Schema.Struct({
  note: Schema.String,
  color: Schema.optional(MarkColor),
  shape: Schema.optional(MarkShape),
})

export type MarkSampleChange = typeof MarkSampleChange.Type

export const MarkSampleLabels = Schema.Struct({
  list: MarkSampleListLabels,
  picture: Schema.String,
  pixels: Schema.String,
  draw: Schema.String,
  names: Schema.Array(MarkSampleName),
  rows: Schema.Array(MarkSampleRow),
})

export type MarkSampleLabels = typeof MarkSampleLabels.Type

/**
 * Builds every label the mark sample shows from the active web translator so
 * the React reference and the Effect UI sample read the same texts in both
 * languages.
 */
export function markSampleLabels(
  translate: TFunction<"web">,
  markers: ReadonlyArray<{ readonly id: string; readonly n: number }>,
  width: number
): MarkSampleLabels {
  const picture = translate("editors.html.image")
  return {
    list: {
      title: translate("editors.mark.title"),
      empty: translate("editors.mark.empty"),
      agent: translate("author.agent"),
      user: translate("author.user"),
      edit: translate("editors.mark.edit"),
      delete: translate("editors.mark.delete"),
      color: translate("editors.mark.color"),
      colorNames: {
        red: translate("editors.mark.red"),
        blue: translate("editors.mark.blue"),
        green: translate("editors.mark.green"),
        yellow: translate("editors.mark.yellow"),
        purple: translate("editors.mark.purple"),
      },
      shape: translate("editors.mark.shape"),
      shapeNames: {
        rect: translate("editors.mark.rectangle"),
        ellipse: translate("editors.mark.circle"),
      },
      save: translate("editors.save"),
      cancel: translate("editors.cancel"),
    },
    picture,
    pixels: translate("editors.pixels", { width }),
    draw: translate("editors.mark.draw"),
    names: markers.map((marker) => ({
      id: marker.id,
      name: translate("editors.mark.target", {
        n: marker.n,
        label: picture,
      }),
    })),
    rows: markers.map((marker) => ({
      id: marker.id,
      note: translate("editors.mark.text", { n: marker.n }),
      edit: translate("editors.mark.editLabel", { n: marker.n }),
      delete: translate("editors.mark.deleteLabel", { n: marker.n }),
    })),
  }
}
