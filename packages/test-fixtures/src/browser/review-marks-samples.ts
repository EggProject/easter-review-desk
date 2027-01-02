import type {
  MarkColor,
  MarkShape,
  Marker
} from "@easter-review-desk/domain-schemas/mark"
import type { TFunction } from "@easter-review-desk/translations/translations"
import {
  markSampleLabels,
  type MarkSampleChange,
  type MarkSampleLabels,
  type MarkSampleRowLabel
} from "./review-marks-labels.ts"

export {
  MarkSampleChange,
  MarkSampleColorNames,
  MarkSampleLabels,
  MarkSampleListLabels,
  MarkSampleName,
  MarkSampleRow,
  MarkSampleRowLabel
} from "./review-marks-labels.ts"

/** The review whose user mark the sample may edit and delete. */
export const SAMPLE_REVIEW_ID = "review-1"

/** The picture width shown with the shared PixelWidth component. */
export const SAMPLE_PICTURE_WIDTH = 800

/**
 * The two marks of the picture mark list test: one agent mark and one
 * editable user mark.
 */
export const SAMPLE_MARKERS: ReadonlyArray<Marker> = [
  {
    id: "mark-1",
    n: 1,
    author: "agent",
    x: 0.125,
    y: 0.25,
    w: 0.375,
    h: 0.5,
    note: "Check contrast"
  },
  {
    id: "mark-2",
    n: 2,
    author: "user",
    color: "purple",
    shape: "ellipse",
    x: 0.5,
    y: 0.5,
    w: 0.25,
    h: 0.25,
    note: "Spacing"
  }
]

/** The draft shown while the sample is in drawing mode. */
export const SAMPLE_DRAFT: {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly color: MarkColor
  readonly shape: MarkShape
} = {
  x: 0.125,
  y: 0.78,
  w: 0.25,
  h: 0.15,
  color: "blue",
  shape: "rect"
}

export function sampleMarkLabels(
  translate: TFunction<"web">
): MarkSampleLabels {
  return markSampleLabels(translate, SAMPLE_MARKERS, SAMPLE_PICTURE_WIDTH)
}

export function sampleRowLabels(
  labels: MarkSampleLabels,
  marker: Pick<Marker, "id">
): MarkSampleRowLabel {
  const row = labels.rows.find((entry) => entry.id === marker.id)
  if (row === undefined) {
    return {
      note: labels.list.title,
      edit: labels.list.edit,
      delete: labels.list.delete
    }
  }
  return { note: row.note, edit: row.edit, delete: row.delete }
}

export function applyMarkChange(
  marker: Marker,
  change: MarkSampleChange
): Marker {
  return {
    ...marker,
    note: change.note,
    ...(change.color === undefined ? {} : { color: change.color }),
    ...(change.shape === undefined ? {} : { shape: change.shape })
  }
}
