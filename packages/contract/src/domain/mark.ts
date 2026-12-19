import { Schema } from "effect"

export const MarkColor = Schema.Literals(["red", "blue", "green", "yellow", "purple"])
export type MarkColor = typeof MarkColor.Type
export const MarkShape = Schema.Literals(["rect", "ellipse"])
export type MarkShape = typeof MarkShape.Type
export const coordinateBounds = Object.freeze({ minimum: 0, maximum: 1 })
export const NormalizedCoordinate = Schema.Finite.check(Schema.isBetween(coordinateBounds))

export const annotationContent = (key: "marks" | "markers") => {
  const minItems = 1
  const properties = { [key]: { minItems } }
  const constraint = key === "markers" ? { required: [key], properties } : { properties }
  return Schema.makeFilter((request: {
    readonly marks?: readonly unknown[]
    readonly markers?: readonly unknown[]
    readonly comment?: string
  }) => request.comment !== undefined || (request[key]?.length ?? 0) >= minItems ||
    { path: [key], issue: "A mark or comment is required" },
  { toJsonSchema: () => ({ anyOf: [constraint, { required: ["comment"] }] }) })
}
export const HtmlAnchor = Schema.Struct({ selector: Schema.String, text: Schema.String })
export type HtmlAnchor = typeof HtmlAnchor.Type
export const MarkPicture = Schema.Struct({ src: Schema.String, width: Schema.Number, height: Schema.Number, x: NormalizedCoordinate, y: NormalizedCoordinate, w: NormalizedCoordinate, h: NormalizedCoordinate })
export type MarkPicture = typeof MarkPicture.Type
export const Passage = Schema.Struct({ side: Schema.Literals(["before", "after"]), start: Schema.Number, end: Schema.Number, quote: Schema.String })
export type Passage = typeof Passage.Type
export const Marker = Schema.Struct({ id: Schema.String, n: Schema.Number, author: Schema.Literals(["agent", "user"]), color: Schema.optional(MarkColor), shape: Schema.optional(MarkShape), x: NormalizedCoordinate, y: NormalizedCoordinate, w: NormalizedCoordinate, h: NormalizedCoordinate, note: Schema.String, sideId: Schema.optional(Schema.Literals(["a", "b"])), width: Schema.optional(Schema.Number), optionId: Schema.optional(Schema.String), frameId: Schema.optional(Schema.String), anchor: Schema.optional(HtmlAnchor), picture: Schema.optional(MarkPicture), passage: Schema.optional(Passage), time: Schema.optional(Schema.Number), htmlPage: Schema.optional(Schema.NonEmptyString) })
export type Marker = typeof Marker.Type
