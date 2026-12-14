import { Schema } from "effect"

export const MarkColor = Schema.Literals(["red", "blue", "green", "yellow", "purple"])
export type MarkColor = typeof MarkColor.Type
export const MarkShape = Schema.Literals(["rect", "ellipse"])
export type MarkShape = typeof MarkShape.Type
const Fraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 }))
export const HtmlAnchor = Schema.Struct({ selector: Schema.String, text: Schema.String })
export type HtmlAnchor = typeof HtmlAnchor.Type
export const MarkPicture = Schema.Struct({ src: Schema.String, width: Schema.Number, height: Schema.Number, x: Fraction, y: Fraction, w: Fraction, h: Fraction })
export type MarkPicture = typeof MarkPicture.Type
export const Passage = Schema.Struct({ side: Schema.Literals(["before", "after"]), start: Schema.Number, end: Schema.Number, quote: Schema.String })
export type Passage = typeof Passage.Type
export const Marker = Schema.Struct({ id: Schema.String, n: Schema.Number, author: Schema.Literals(["agent", "user"]), color: Schema.optional(MarkColor), shape: Schema.optional(MarkShape), x: Fraction, y: Fraction, w: Fraction, h: Fraction, note: Schema.String, sideId: Schema.optional(Schema.Literals(["a", "b"])), width: Schema.optional(Schema.Number), optionId: Schema.optional(Schema.String), frameId: Schema.optional(Schema.String), anchor: Schema.optional(HtmlAnchor), picture: Schema.optional(MarkPicture), passage: Schema.optional(Passage), time: Schema.optional(Schema.Number), htmlPage: Schema.optional(Schema.NonEmptyString) })
export type Marker = typeof Marker.Type
