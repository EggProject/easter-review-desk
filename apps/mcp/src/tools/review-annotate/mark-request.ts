import type { AnnotationRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { ReviewKindSchema } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import {
  FrameImageMark,
  HtmlStateMark,
  SideImageMark,
  TextMark,
  VariantMark,
  VideoMark,
} from "@easter-review-desk-mcp/contract/mcp/markers"
import type { InputMark } from "@easter-review-desk-mcp/contract/mcp/markers"
import { mcpParseOptions } from "@easter-review-desk-mcp/contract/mcp/wire-values"
import { Option, Schema } from "effect"

const SideText = Schema.Struct({ label: Schema.String, text: Schema.String })

export const ReviewTarget = Schema.Struct({
  kind: ReviewKindSchema,
  rounds: Schema.Array(Schema.Struct({ n: Schema.Int })),
  before: Schema.optionalKey(Schema.NullOr(SideText)),
  after: Schema.optionalKey(Schema.NullOr(SideText)),
})
export type ReviewTarget = typeof ReviewTarget.Type
type AnnotationMark = AnnotationRequest["marks"][number]

const decodeSideImage = Schema.decodeUnknownOption(SideImageMark, mcpParseOptions)
const decodeFrameImage = Schema.decodeUnknownOption(FrameImageMark, mcpParseOptions)
const decodeText = Schema.decodeUnknownOption(TextMark, mcpParseOptions)
const decodeVideo = Schema.decodeUnknownOption(VideoMark, mcpParseOptions)
const decodeHtmlState = Schema.decodeUnknownOption(HtmlStateMark, mcpParseOptions)
const decodeVariant = Schema.decodeUnknownOption(VariantMark, mcpParseOptions)

function mismatch(mark: InputMark, kind: ReviewTarget["kind"]): never {
  throw new Error(`${String(mark.n)}: a(z) ${kind} tételhez ez a jelölés nem illik.`)
}

function expectMark<SchemaType>(
  decoded: Option.Option<SchemaType>,
  mark: InputMark,
  kind: ReviewTarget["kind"],
): SchemaType {
  if (Option.isNone(decoded)) return mismatch(mark, kind)
  return decoded.value
}

function area(mark: { x: number; y: number; w: number; h: number }) {
  return { x: mark.x, y: mark.y, w: mark.w, h: mark.h }
}

function colorField(mark: { color?: AnnotationMark["color"] }) {
  return mark.color === undefined ? {} : { color: mark.color }
}

function variantRequest(review: ReviewTarget, marker: InputMark): AnnotationMark {
  const mark = expectMark(decodeVariant(marker), marker, review.kind)
  return {
    kind: "variants",
    n: mark.n,
    optionId: mark.optionId,
    ...("anchor" in mark ? { anchor: { selector: mark.anchor.selector, text: "" } } : {}),
    ...("x" in mark ? area(mark) : {}),
    note: mark.note,
    ...colorField(mark),
  }
}

function textRequest(review: ReviewTarget, marker: InputMark): AnnotationMark {
  const mark = expectMark(decodeText(marker), marker, review.kind)
  const { side, quote } = mark.passage
  const text = (side === "before" ? review.before : review.after)?.text
  const start = text === undefined ? -1 : text.indexOf(quote)
  if (quote.length === 0 || start < 0) {
    throw new Error(`${String(mark.n)}: a(z) „${quote}” idézet nem található a(z) ${side} szövegben.`)
  }
  return {
    kind: "text",
    n: mark.n,
    note: mark.note,
    passage: { side, quote, start, end: start + quote.length },
  }
}

function videoRequest(review: ReviewTarget, marker: InputMark): AnnotationMark {
  const mark = expectMark(decodeVideo(marker), marker, review.kind)
  return { kind: "video", n: mark.n, note: mark.note, time: mark.time }
}

function htmlRequest(review: ReviewTarget, marker: InputMark): AnnotationMark {
  const mark = expectMark(decodeHtmlState(marker), marker, review.kind)
  return {
    kind: "html",
    n: mark.n,
    sideId: mark.sideId,
    width: mark.width,
    ...("x" in mark ? area(mark) : {}),
    note: mark.note,
    ...colorField(mark),
    anchor: { selector: mark.anchor.selector, text: "" },
  }
}

function imageRequest(review: ReviewTarget, marker: InputMark): AnnotationMark {
  const mark = expectMark(decodeSideImage(marker), marker, review.kind)
  if (review.kind === "html" || review.kind === "text" || review.kind === "video" ||
    review.kind === "variants" || review.kind === "batch") return mismatch(marker, review.kind)
  return {
    kind: review.kind,
    n: mark.n,
    sideId: mark.sideId,
    width: mark.width,
    ...area(mark),
    note: mark.note,
    ...colorField(mark),
  }
}

function batchRequest(review: ReviewTarget, marker: InputMark): AnnotationMark {
  const mark = expectMark(decodeFrameImage(marker), marker, review.kind)
  return {
    kind: "batch",
    n: mark.n,
    frameId: mark.frameId,
    ...area(mark),
    note: mark.note,
    ...colorField(mark),
  }
}

export function annotationMark(review: ReviewTarget, marker: InputMark): AnnotationMark {
  switch (review.kind) {
    case "text": return textRequest(review, marker)
    case "video": return videoRequest(review, marker)
    case "html": return htmlRequest(review, marker)
    case "variants": return variantRequest(review, marker)
    case "batch": return batchRequest(review, marker)
    case "before-after":
    case "spec-vs-result":
    case "reference-vs-ours":
    case "single":
      return imageRequest(review, marker)
  }
}
