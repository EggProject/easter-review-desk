import { Schema } from "effect"

export const Shot = Schema.Struct({ id: Schema.String, src: Schema.String, width: Schema.Number, measuredWidth: Schema.Number, height: Schema.Number, capturedAt: Schema.String, commit: Schema.String })
export type Shot = typeof Shot.Type
export const Side = Schema.Struct({ id: Schema.Literals(["a", "b"]), label: Schema.String, shots: Schema.Array(Shot) })
export type Side = typeof Side.Type
export const HtmlBundle = Schema.Struct({ id: Schema.String, flavor: Schema.Literals(["mockup", "prototype"]), entry: Schema.String, files: Schema.Record(Schema.String, Schema.String), widths: Schema.Array(Schema.Number) })
export type HtmlBundle = typeof HtmlBundle.Type
export const HtmlPane = Schema.Struct({ id: Schema.Literals(["a", "b"]), label: Schema.String, bundle: HtmlBundle })
export type HtmlPane = typeof HtmlPane.Type
export const Frame = Schema.Struct({ id: Schema.String, page: Schema.String, shot: Shot, verdict: Schema.optional(Schema.Literals(["ok", "change"])), note: Schema.optional(Schema.String) })
export type Frame = typeof Frame.Type
