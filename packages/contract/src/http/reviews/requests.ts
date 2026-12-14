import { Schema, Struct } from "effect"
import { Multipart } from "effect/http"
import { HttpApiSchema } from "effect/http-api"
import { Marker } from "../../domain/mark.ts"
import { Batch, BeforeAfter, Comment, Html, Option, Outcome, ReferenceVsOurs, Single, SpecVsResult, TextReview, Variants, Video } from "../../domain/review.ts"
import { Decision } from "../../domain/decision.ts"
import { Frame, HtmlBundle, Side } from "../../domain/media.ts"

export const ReviewKindSchema = Schema.Literals([
  BeforeAfter.fields.kind.literal,
  SpecVsResult.fields.kind.literal,
  ReferenceVsOurs.fields.kind.literal,
  Single.fields.kind.literal,
  Variants.fields.kind.literal,
  TextReview.fields.kind.literal,
  Video.fields.kind.literal,
  Batch.fields.kind.literal,
  Html.fields.kind.literal,
])
export type ReviewKindSchema = typeof ReviewKindSchema.Type

export const ReviewParams = Schema.Struct({ reviewId: Schema.NonEmptyString })
export type ReviewParams = typeof ReviewParams.Type
export const MarkParams = Schema.Struct({ reviewId: Schema.NonEmptyString, markerId: Schema.NonEmptyString })
export type MarkParams = typeof MarkParams.Type
export const FrameParams = Schema.Struct({ reviewId: Schema.NonEmptyString, frameId: Schema.NonEmptyString })
export type FrameParams = typeof FrameParams.Type

const MarkInput = Schema.Struct({
  ...Struct.omit(Marker.fields, ["id", "n"]),
  htmlPage: Schema.optional(Schema.NonEmptyString),
})
type MarkInput = typeof MarkInput.Type

const targetFields = ["sideId", "width", "optionId", "frameId", "anchor", "picture", "passage", "time", "htmlPage"] as const
type TargetField = typeof targetFields[number]

const allowedTargets = {
  "before-after": ["sideId", "width"],
  "spec-vs-result": ["sideId", "width"],
  "reference-vs-ours": ["sideId", "width"],
  "single": ["sideId", "width"],
  "variants": ["optionId", "width", "anchor", "picture", "htmlPage"],
  "batch": ["frameId"],
  "text": ["passage"],
  "video": ["time"],
  "html": ["sideId", "width", "anchor", "picture", "htmlPage"],
} as const satisfies Record<ReviewKindSchema, ReadonlyArray<TargetField>>

const requiredTargets = {
  "before-after": ["sideId", "width"],
  "spec-vs-result": ["sideId", "width"],
  "reference-vs-ours": ["sideId", "width"],
  "single": ["sideId", "width"],
  "variants": ["optionId"],
  "batch": ["frameId"],
  "text": ["passage"],
  "video": ["time"],
  "html": ["sideId", "width", "anchor", "picture"],
} as const satisfies Record<ReviewKindSchema, ReadonlyArray<TargetField>>

type TargetIssue = { readonly path: ReadonlyArray<PropertyKey>; readonly issue: string }

const markTargetIssue = (mark: MarkInput & { readonly kind: ReviewKindSchema }, upload = false): TargetIssue | undefined => {
  const allowed: ReadonlyArray<TargetField> = allowedTargets[mark.kind]
  for (const field of targetFields) {
    if (mark[field] !== undefined && !allowed.includes(field)) {
      return { path: [field], issue: `a ${field} mark does not fit a ${mark.kind} item` }
    }
  }
  for (const field of requiredTargets[mark.kind]) {
    if (mark[field] === undefined && !(upload && mark.kind === "html" && field === "picture")) {
      return { path: [field], issue: `a ${mark.kind} item needs a ${field} mark` }
    }
  }
  return undefined
}

export const SaveMarkRequest = Schema.Struct({
  kind: ReviewKindSchema,
  ...MarkInput.fields,
}).check(Schema.makeFilter((mark) => markTargetIssue(mark)))
export type SaveMarkRequest = typeof SaveMarkRequest.Type

export const EditMarkRequest = Schema.Struct(Struct.pick(Marker.fields, ["note", "color", "shape"]))
export type EditMarkRequest = typeof EditMarkRequest.Type

export const BatchResultRequest = Schema.Struct({
  verdict: Schema.required(Frame.fields.verdict),
  note: Frame.fields.note,
})
export type BatchResultRequest = typeof BatchResultRequest.Type

export const DecisionRequest = Schema.Struct({
  outcome: Outcome,
  optionId: Schema.optional(Schema.NonEmptyString),
  note: Decision.fields.note,
})
export type DecisionRequest = typeof DecisionRequest.Type

export const WithdrawRequest = Schema.Struct({ reason: Schema.NonEmptyString })
export type WithdrawRequest = typeof WithdrawRequest.Type

export const CommentRequest = Schema.Struct(Struct.pick(Comment.fields, ["author", "text"]))
export type CommentRequest = typeof CommentRequest.Type

const UploadImage = Schema.Struct({ path: Schema.String, width: Schema.Number, commit: Schema.String })
const UploadSide = Schema.Struct({ id: Side.fields.id, label: Side.fields.label, images: Schema.Array(UploadImage) })
const UploadBundle = Schema.Struct({
  flavor: HtmlBundle.fields.flavor,
  states: Schema.NonEmptyArray(Schema.Struct({ label: Schema.String, folder: Schema.String, entry: Schema.String })),
  widths: HtmlBundle.fields.widths,
})
const UploadOption = Schema.Struct({
  ...Struct.pick(Option.fields, ["id", "label", "description", "recommended"]),
  image: Schema.optional(UploadImage),
  bundle: Schema.optional(UploadBundle),
})
const UploadFrame = Schema.Struct({
  id: Frame.fields.id,
  page: Frame.fields.page,
  image: UploadImage,
})

const UploadMetaBase = Schema.Struct({
  sessionId: Schema.NonEmptyString,
  title: Schema.String,
  question: Schema.String,
  kind: ReviewKindSchema,
  issueKey: Schema.String,
  page: Schema.String,
  tags: Schema.Array(Schema.String),
  sides: Schema.optional(Schema.Array(UploadSide)),
  options: Schema.optional(Schema.Array(UploadOption)),
  markers: Schema.optional(Schema.Array(MarkInput)),
  before: Schema.optional(TextReview.fields.before),
  after: Schema.optional(TextReview.fields.after),
  frames: Schema.optional(Schema.Array(UploadFrame)),
  html: Schema.optional(UploadBundle),
  current: Schema.optional(UploadImage),
  src: Schema.optional(Schema.String),
  reviewId: Schema.optional(Schema.NonEmptyString),
  summary: Schema.optional(Schema.String),
})

const uploadMarkerIssues = (meta: typeof UploadMetaBase.Type): ReadonlyArray<Schema.FilterIssue> => {
  const issues: Array<Schema.FilterIssue> = []
  for (const [index, mark] of (meta.markers ?? []).entries()) {
    const target = markTargetIssue({ ...mark, kind: meta.kind }, true)
    if (target !== undefined) {
      issues.push({ path: ["markers", index, ...target.path], issue: target.issue })
    }
  }
  return issues
}

export const UploadMeta = UploadMetaBase.check(Schema.makeFilter(uploadMarkerIssues))
export type UploadMeta = typeof UploadMeta.Type

export const uploadNeedsZip = (meta: UploadMeta): boolean =>
  meta.kind === "html" || meta.html !== undefined || (meta.options ?? []).some(({ bundle }) => bundle !== undefined)

export const UploadRequest = Schema.Struct({
  file: Schema.optional(Schema.Union([Multipart.SingleFileSchema, Schema.NonEmptyArray(Multipart.PersistedFileSchema)])),
  meta: Schema.fromJsonString(UploadMeta),
}).check(Schema.makeFilter(({ meta, file }) =>
  meta.kind === "text" || uploadNeedsZip(meta) || file !== undefined || { path: ["file"], issue: "A file is required" },
)).pipe(HttpApiSchema.asMultipart())
export type UploadRequest = typeof UploadRequest.Type
