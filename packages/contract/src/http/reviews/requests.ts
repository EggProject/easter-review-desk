import { Schema, Struct } from "effect"
import { Multipart } from "effect/http"
import { HttpApiSchema } from "effect/http-api"
import { Marker } from "../../domain/mark.ts"
import { Batch, BeforeAfter, Comment, Html, Option, Outcome, ReferenceVsOurs, Single, SpecVsResult, TextReview, Variants, Video } from "../../domain/review.ts"
import { Decision } from "../../domain/decision.ts"
import { Frame, HtmlBundle, Side } from "../../domain/media.ts"
import { rawUploadLimit } from "./upload-limit.ts"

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

const MarkInput = Schema.Struct(Struct.omit(Marker.fields, ["id", "n"]))
type MarkInput = typeof MarkInput.Type
const SubmittedMarkNumber = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER - 1 }))
const UploadMark = Schema.Struct({ ...MarkInput.fields, n: SubmittedMarkNumber })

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
type MarkTarget = Pick<MarkInput, TargetField> & { readonly kind: ReviewKindSchema }

const markTargetIssue = (mark: MarkTarget, source: "save" | "upload" | "annotation" = "save"): TargetIssue | undefined => {
  const allowed: ReadonlyArray<TargetField> = allowedTargets[mark.kind]
  for (const field of targetFields) {
    if (mark[field] !== undefined && !allowed.includes(field)) {
      return { path: [field], issue: `a ${field} mark does not fit a ${mark.kind} item` }
    }
  }
  for (const field of requiredTargets[mark.kind]) {
    const optionalHtml = mark.kind === "html" &&
      ((field === "picture" && source !== "save") || (field === "width" && source === "annotation"))
    if (mark[field] === undefined && !optionalHtml) {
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

const regionFields = ["x", "y", "w", "h"] as const
const regionlessKinds = ["text", "video"] as const
const AnnotationMark = Schema.Struct({
  kind: ReviewKindSchema,
  n: SubmittedMarkNumber,
  ...Struct.omit(MarkInput.fields, ["author", ...regionFields]),
  x: Schema.optionalKey(Marker.fields.x),
  y: Schema.optionalKey(Marker.fields.y),
  w: Schema.optionalKey(Marker.fields.w),
  h: Schema.optionalKey(Marker.fields.h),
}).check(Schema.makeFilter((mark) => {
  const present = regionFields.find((field) => mark[field] !== undefined)
  const regionless = regionlessKinds.some((kind) => kind === mark.kind)
  if (regionless && present !== undefined) {
    return { path: [present], issue: `A ${mark.kind} mark has no region field` }
  }
  const missing = regionFields.find((field) => mark[field] === undefined)
  const isImage = !regionless && mark.kind !== "html" &&
    (mark.kind !== "variants" || mark.anchor === undefined)
  if (missing !== undefined && (isImage || present !== undefined)) {
    return { path: [missing], issue: "A region needs all four coordinates" }
  }
  return markTargetIssue(mark, "annotation")
}, {
  toJsonSchema: () => ({
    description: "A text or video mark has no region field.",
    anyOf: [
      { properties: { kind: { not: { enum: regionlessKinds } } }, required: regionFields },
      {
        anyOf: [
          { properties: { kind: { enum: [...regionlessKinds, "html"] } } },
          { properties: { kind: { const: "variants" } }, required: ["anchor"] },
        ],
        not: { anyOf: regionFields.map((field) => ({ required: [field] })) },
      },
    ],
  }),
}))

export const AnnotationRequest = Schema.Struct({
  round: Schema.Int,
  marks: Schema.Array(AnnotationMark),
  comment: Schema.optionalKey(Comment.fields.text),
}).check(Schema.makeFilter(({ marks, comment }) =>
  marks.length > 0 || comment !== undefined || { path: ["marks"], issue: "A mark or comment is required" },
  { toJsonSchema: () => ({ anyOf: [{ properties: { marks: { minItems: 1 } } }, { required: ["comment"] }] }) },
))
export type AnnotationRequest = typeof AnnotationRequest.Type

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
  markers: Schema.optional(Schema.Array(UploadMark)),
  before: Schema.optional(TextReview.fields.before),
  after: Schema.optional(TextReview.fields.after),
  frames: Schema.optional(Schema.Array(UploadFrame)),
  html: Schema.optional(UploadBundle),
  current: Schema.optional(UploadImage),
  src: Schema.optionalKey(Schema.String.annotate({
    description: `For video, omit only for one raw file of at most ${String(rawUploadLimit / 1_000_000)} MB (${rawUploadLimit.toLocaleString("en-US")} bytes) to use its filename. When present, supply a non-blank exact filename, or the exact member path for a ZIP.`,
  })),
  reviewId: Schema.optional(Schema.NonEmptyString),
  summary: Schema.optional(Schema.String),
})

const uploadMarkerIssues = (meta: typeof UploadMetaBase.Type): ReadonlyArray<Schema.FilterIssue> => {
  const issues: Array<Schema.FilterIssue> = []
  for (const [index, mark] of (meta.markers ?? []).entries()) {
    const target = markTargetIssue({ ...mark, kind: meta.kind }, "upload")
    if (target !== undefined) {
      issues.push({ path: ["markers", index, ...target.path], issue: target.issue })
    }
  }
  return issues
}

export const UploadMeta = UploadMetaBase.check(Schema.makeFilter(({ kind, src }) =>
  kind !== "video" || src === undefined || src.trim().length > 0 ||
    { path: ["src"], issue: "Expected a non-blank video source" },
), Schema.makeFilter(uploadMarkerIssues), Schema.makeFilter(({ markers }) => {
  const numbers = new Set<number>()
  for (const [index, { n }] of (markers ?? []).entries()) {
    if (numbers.has(n)) return { path: ["markers", index, "n"], issue: "A marker number must be unique within its round" }
    numbers.add(n)
  }
}))
export type UploadMeta = typeof UploadMeta.Type

export const uploadNeedsZip = (meta: UploadMeta): boolean =>
  meta.kind === "html" || meta.html !== undefined || (meta.options ?? []).some(({ bundle }) => bundle !== undefined)

export const UploadRequest = Schema.Struct({
  file: Schema.optional(Schema.Union([Multipart.SingleFileSchema, Schema.NonEmptyArray(Multipart.PersistedFileSchema)])),
  meta: Schema.fromJsonString(UploadMeta),
}).check(
  Schema.makeFilter(({ meta, file }) =>
    meta.kind === "text" || uploadNeedsZip(meta) || file !== undefined || { path: ["file"], issue: "A file is required" },
  ),
  Schema.makeFilter(({ meta }) => {
    if (meta.kind !== "variants") return undefined
    const invalid = meta.options?.findIndex(({ image, bundle }) => (image === undefined) === (bundle === undefined)) ?? -1
    return invalid === -1 ||
      { path: ["meta", "options", invalid], issue: "Expected exactly one picture or HTML bundle" }
  }),
).pipe(HttpApiSchema.asMultipart())
export type UploadRequest = typeof UploadRequest.Type
