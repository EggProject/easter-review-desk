import { Schema } from "effect"
import { Batch, BeforeAfter, Html, ReferenceVsOurs, Single, SpecVsResult, TextReview, Variants, Video } from "@easter-review-desk/domain-schemas/review"
import { rawUploadLimit } from "@easter-review-desk/http-contract/reviews/upload-limit"
import { DecisionRow } from "./decision-row.ts"
import { FrameImageMark, HtmlStateMark, SideImageMark, TextMark, VariantMark, VideoMark } from "./markers.ts"
import { FirstSide, SecondSide, SendFrame, SendHtml, SendOption, SendShot, SendVariantOption, SingleSide } from "./send-media.ts"
import { callToolResult } from "./tool-result.ts"
import { ArchivePath, LocalMediaPath } from "./wire-values.ts"

const base = {
  title: Schema.String,
  question: Schema.String,
  issue: Schema.optionalKey(Schema.String),
  page: Schema.optionalKey(Schema.String),
  tags: Schema.optionalKey(Schema.Array(Schema.String)),
  options: Schema.optionalKey(Schema.Array(SendOption)),
  review_id: Schema.optionalKey(Schema.String),
  summary: Schema.optionalKey(Schema.String),
}
const sideMarkers = Schema.optionalKey(Schema.Array(SideImageMark))
// A singleton field enum lets Effect report an invalid discriminator at its key.
const pair = (kind: typeof BeforeAfter.fields.kind) =>
  Schema.Struct({
    ...base, kind: Schema.Literals([kind.literal]), upload: Schema.String, sides: Schema.Tuple([FirstSide, SecondSide]), markers: sideMarkers,
  })

const singleSides = Schema.Tuple([SingleSide])
const single = { ...base, kind: Schema.Literals([Single.fields.kind.literal]), markers: sideMarkers }
const SingleLocal = Schema.Struct({ ...single, upload: LocalMediaPath, sides: Schema.optionalKey(singleSides) })
const SingleArchive = Schema.Struct({ ...single, upload: Schema.String, sides: singleSides })

const VariantInput = Schema.Struct({
  ...base,
  kind: Schema.Literals([Variants.fields.kind.literal]),
  options: Schema.Array(SendVariantOption),
  upload: Schema.optionalKey(Schema.String),
  current: Schema.optionalKey(SendShot),
  markers: Schema.optionalKey(Schema.Array(VariantMark)),
}).check(Schema.makeFilter((request) => {
  const { current, options, upload, markers = [] } = request
  if (upload === undefined && (current !== undefined || options.length > 0)) {
    return { path: ["upload"], issue: "Archive media requires a ZIP upload" }
  }
  for (const [index, mark] of markers.entries()) {
    const target = options.find((option) => option.id === mark.optionId)
    if (target === undefined) return { path: ["markers", index, "optionId"], issue: "The option is absent from options" }
    if ("anchor" in mark ? target.bundle === undefined : target.shot === undefined) {
      return { path: ["markers", index, "optionId"], issue: "The marker must target an option with matching media" }
    }
  }
  return undefined
}))

const video = { ...base, kind: Schema.Literals([Video.fields.kind.literal]), markers: Schema.optionalKey(Schema.Array(VideoMark)) }
const VideoLocal = Schema.Struct({ ...video, upload: LocalMediaPath })
const VideoArchive = Schema.Struct({ ...video, upload: Schema.String, src: ArchivePath })

export const reviewSendDescription = `Send a review or a correction. Request a signed upload using file metadata. Run curl from the directory containing the readable local file path for one non-HTML file of at most ${String(rawUploadLimit / 1_000_000)} MB (${rawUploadLimit.toLocaleString("en-US")} bytes). Use one ZIP for larger files or multiple files. HTML mockups and prototypes always use a ZIP. Name the ZIP members by their archive-relative paths in the call. A text mark selects the first occurrence of the quotation on the specified side. To mark a later occurrence, include enough surrounding text to make the quotation unique on that side.`

export const ReviewSendInput = Schema.Union([
  pair(BeforeAfter.fields.kind),
  pair(SpecVsResult.fields.kind),
  pair(ReferenceVsOurs.fields.kind),
  SingleLocal,
  SingleArchive,
  VariantInput,
  Schema.Struct({
    ...base, kind: Schema.Literals([TextReview.fields.kind.literal]), before: TextReview.fields.before, after: TextReview.fields.after,
    markers: Schema.optionalKey(Schema.Array(TextMark)),
  }),
  VideoLocal,
  VideoArchive,
  Schema.Struct({
    ...base, kind: Schema.Literals([Batch.fields.kind.literal]), upload: Schema.String, frames: Schema.NonEmptyArray(SendFrame),
    markers: Schema.optionalKey(Schema.Array(FrameImageMark)),
  }),
  Schema.Struct({
    ...base, kind: Schema.Literals([Html.fields.kind.literal]), upload: Schema.String, html: SendHtml,
    markers: Schema.optionalKey(Schema.Array(HtmlStateMark)),
  }),
]).check(Schema.makeFilter((request) => {
  if (request.review_id !== undefined && request.summary === undefined) {
    return { path: ["summary"], issue: "A correction requires a summary" }
  }
  if (request.summary !== undefined && request.review_id === undefined) {
    return { path: ["review_id"], issue: "A correction requires a review ID" }
  }
  return undefined
}, {
  toJsonSchema: () => ({ dependentRequired: { review_id: ["summary"], summary: ["review_id"] } }),
})).annotate({ description: reviewSendDescription })
export type ReviewSendInput = typeof ReviewSendInput.Type

export const ReviewSendResult = callToolResult(Schema.Struct({
  id: Schema.String,
  url: Schema.String,
  round: Schema.Int,
  warnings: Schema.Array(Schema.String),
  previousDecisions: Schema.Array(DecisionRow),
  delivery: Schema.Literals(["notified", "neither"]),
}).check(Schema.makeFilter((response) =>
  response.delivery !== "neither" || response.warnings.some((warning) => warning.trim().length > 0) ||
  { path: ["warnings"], issue: "A delivery warning must name the reason" },
)))
export type ReviewSendResult = typeof ReviewSendResult.Type
