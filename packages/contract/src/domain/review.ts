import { contractConfig } from "../config.ts"
import { Schema } from "effect"
import { BatchSummary } from "./batch-summary.ts"
import { Frame, HtmlBundle, HtmlPane, Shot, Side } from "./media.ts"
import { Marker } from "./mark.ts"

export const ReviewStatus = Schema.Literals(["waiting-user", "waiting-agent", "decided", "superseded"])
export type ReviewStatus = typeof ReviewStatus.Type
export const Outcome = Schema.Literals(["accepted", "accepted-with-changes", "rejected"])
export type Outcome = typeof Outcome.Type
export const Option = Schema.Struct({ id: Schema.String, label: Schema.String, description: Schema.String, recommended: Schema.Boolean, shot: Schema.optional(Shot), bundle: Schema.optional(HtmlBundle) })
export type Option = typeof Option.Type
const VariantOption = Option.check(Schema.makeFilter((option) => (option.shot === undefined) !== (option.bundle === undefined) || { path: ["shot"], issue: "Expected exactly one picture or HTML bundle" }))
export const Comment = Schema.Struct({ id: Schema.String, author: Schema.Literals(["agent", "user"]), text: Schema.String, at: Schema.String })
export type Comment = typeof Comment.Type
export const Round = Schema.Struct({
  n: Schema.Number, at: Schema.String, summary: Schema.String,
  outcome: Schema.optional(Outcome), note: Schema.optional(Schema.String), batch: Schema.optionalKey(BatchSummary),
})
export type Round = typeof Round.Type
const base = { id: Schema.String, title: Schema.String, question: Schema.String, issueKey: Schema.String, sessionId: Schema.String, page: Schema.String, tags: Schema.Array(Schema.String), status: ReviewStatus, createdAt: Schema.String, rounds: Schema.Array(Round), options: Schema.Array(Option), markers: Schema.Array(Marker), comments: Schema.Array(Comment), decisionId: Schema.optional(Schema.String) }
const pair = (kind: "before-after" | "spec-vs-result" | "reference-vs-ours") => Schema.Struct({ ...base, kind: Schema.Literal(kind), sides: Schema.Tuple([Side, Side]) })
export const BeforeAfter = pair("before-after")
export const SpecVsResult = pair("spec-vs-result")
export const ReferenceVsOurs = pair("reference-vs-ours")
export const Single = Schema.Struct({ ...base, kind: Schema.Literal("single"), sides: Schema.Tuple([Side]) })
export const Variants = Schema.Struct({ ...base, kind: Schema.Literal("variants"), options: Schema.Array(VariantOption), current: Schema.optional(Shot) })
const textSide = Schema.Struct({ label: Schema.String, text: Schema.String })
export const TextReview = Schema.Struct({ ...base, kind: Schema.Literal("text"), before: textSide, after: textSide })
export const Video = Schema.Struct({ ...base, kind: Schema.Literal("video"), src: Schema.String })
export const Batch = Schema.Struct({ ...base, kind: Schema.Literal("batch"), frames: Schema.NonEmptyArray(Frame) })
const { minHtmlPanes, maxHtmlPanes } = contractConfig
export const htmlPaneCount = Schema.isBetweenLength(minHtmlPanes, maxHtmlPanes)
// Upload and decision projections historically omit the full range in OpenAPI.
// Publish an explicit restriction whenever only one cardinality is allowed.
export const projectedPaneCount = minHtmlPanes === maxHtmlPanes
  ? htmlPaneCount
  : Schema.isBetweenLength(minHtmlPanes, maxHtmlPanes, { toJsonSchema: () => ({}) })
export const Html = Schema.Struct({ ...base, kind: Schema.Literal("html"), panes: Schema.Array(HtmlPane).check(htmlPaneCount) })
export const Review = Schema.Union([BeforeAfter, SpecVsResult, ReferenceVsOurs, Single, Variants, TextReview, Video, Batch, Html])
export type Review = typeof Review.Type
export type ReviewKind = Review["kind"]
