import { Schema, Struct } from "effect"
import { HtmlAnchor, MarkPicture, Marker, Passage } from "@easter-review-desk/domain-schemas/mark"

const common = { n: Schema.Int, note: Marker.fields.note }
const rectangle = Struct.pick(Marker.fields, ["x", "y", "w", "h"])
const color = Schema.optionalKey(Schema.required(Marker.fields.color))
const side = { sideId: Schema.required(Marker.fields.sideId), width: Schema.Int }
const option = { optionId: Schema.required(Marker.fields.optionId) }
const frame = { frameId: Schema.required(Marker.fields.frameId) }
const image = { ...common, ...rectangle, color }
const anchor = Schema.Struct({ selector: HtmlAnchor.fields.selector })
const passage = Schema.Struct(Struct.pick(Passage.fields, ["side", "quote"]))
const picture = Schema.Struct(Struct.pick(MarkPicture.fields, ["src", "x", "y", "w", "h"]))

const htmlRegion = <const Fields extends Schema.Struct.Fields>(fields: Fields) =>
  Schema.Union([Schema.Struct(fields), Schema.Struct({ ...fields, ...rectangle })])

export const SideImageMark = Schema.Struct({ ...image, ...side })
const OptionImageMark = Schema.Struct({ ...image, ...option })
export const FrameImageMark = Schema.Struct({ ...image, ...frame })
export const TextMark = Schema.Struct({ ...common, passage })
export const VideoMark = Schema.Struct({ ...common, time: Schema.Finite })
export const HtmlStateMark = htmlRegion({ ...common, ...side, anchor, color })
export const HtmlOptionMark = htmlRegion({ ...common, ...option, anchor, color })
export const VariantMark = Schema.Union([OptionImageMark, HtmlOptionMark])

export const InputMark = Schema.Union([
  SideImageMark, OptionImageMark, FrameImageMark, TextMark, VideoMark, HtmlStateMark, HtmlOptionMark,
])
export type InputMark = typeof InputMark.Type

const savedImage = { ...image, cropPath: Schema.String }
const savedHtml = { ...common, anchor: HtmlAnchor, width: Schema.Int, picture, color }
const savedPassage = Schema.Struct({ ...passage.fields, start: Schema.Int, end: Schema.Int })

export const DecisionMark = Schema.Union([
  Schema.Struct({ ...savedImage, ...side }),
  Schema.Struct({ ...savedImage, ...option }),
  Schema.Struct({ ...savedImage, ...frame }),
  Schema.Struct({ ...common, passage: savedPassage }),
  VideoMark,
  htmlRegion({ ...savedHtml, ...side }),
  htmlRegion({ ...savedHtml, ...option }),
])
export type DecisionMark = typeof DecisionMark.Type
