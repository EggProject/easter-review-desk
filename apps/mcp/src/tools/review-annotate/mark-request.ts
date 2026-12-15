import type { SaveMarkRequest } from "@easter-review-desk-mcp/contract/http/reviews/requests"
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
const OptionTarget = Schema.Struct({
  id: Schema.String,
  bundle: Schema.optionalKey(Schema.NullOr(Schema.Struct({ widths: Schema.Array(Schema.Number) }))),
})

export const ReviewTarget = Schema.Struct({
  kind: ReviewKindSchema,
  before: Schema.optionalKey(Schema.NullOr(SideText)),
  after: Schema.optionalKey(Schema.NullOr(SideText)),
  options: Schema.optionalKey(Schema.NullOr(Schema.Array(OptionTarget))),
})
export type ReviewTarget = typeof ReviewTarget.Type

const decodeSideImage = Schema.decodeUnknownOption(SideImageMark, mcpParseOptions)
const decodeFrameImage = Schema.decodeUnknownOption(FrameImageMark, mcpParseOptions)
const decodeText = Schema.decodeUnknownOption(TextMark, mcpParseOptions)
const decodeVideo = Schema.decodeUnknownOption(VideoMark, mcpParseOptions)
const decodeHtmlState = Schema.decodeUnknownOption(HtmlStateMark, mcpParseOptions)
const decodeVariant = Schema.decodeUnknownOption(VariantMark, mcpParseOptions)

const selectionPlaceholder = {
  src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADUlEQVQImWNgYGBgAAAABQABh6FO1AAAAABJRU5ErkJggg==",
  width: 1,
  height: 1,
  x: 0,
  y: 0,
  w: 1,
  h: 1,
} as const

const fullElement = { x: 0, y: 0, w: 1, h: 1 }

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

function colorField(mark: { color?: SaveMarkRequest["color"] }) {
  return mark.color === undefined ? {} : { color: mark.color }
}

function htmlFields(selector: string) {
  return {
    anchor: { selector, text: "" },
    picture: selectionPlaceholder,
  }
}

function variantRequest(review: ReviewTarget, marker: InputMark): SaveMarkRequest {
  const mark = expectMark(decodeVariant(marker), marker, review.kind)
  if ("anchor" in mark) {
    const width = review.options?.find(({ id }) => id === mark.optionId)?.bundle?.widths[0]
    if (width === undefined) throw new Error(`${mark.optionId}: az opció nem HTML változat.`)
    return {
      kind: "variants",
      author: "agent",
      optionId: mark.optionId,
      width,
      ...area("x" in mark ? mark : fullElement),
      note: mark.note,
      ...colorField(mark),
      ...htmlFields(mark.anchor.selector),
    }
  }
  return {
    kind: "variants",
    author: "agent",
    optionId: mark.optionId,
    ...area(mark),
    note: mark.note,
    ...colorField(mark),
  }
}

function textRequest(review: ReviewTarget, marker: InputMark): SaveMarkRequest {
  const mark = expectMark(decodeText(marker), marker, review.kind)
  const { side, quote } = mark.passage
  const text = (side === "before" ? review.before : review.after)?.text
  const start = text === undefined ? -1 : text.indexOf(quote)
  if (quote.length === 0 || start < 0) {
    throw new Error(`${String(mark.n)}: a(z) „${quote}” idézet nem található a(z) ${side} szövegben.`)
  }
  return {
    kind: "text",
    author: "agent",
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    note: mark.note,
    passage: { side, quote, start, end: start + quote.length },
  }
}

function videoRequest(review: ReviewTarget, marker: InputMark): SaveMarkRequest {
  const mark = expectMark(decodeVideo(marker), marker, review.kind)
  return { kind: "video", author: "agent", x: 0, y: 0, w: 0, h: 0, note: mark.note, time: mark.time }
}

function htmlRequest(review: ReviewTarget, marker: InputMark): SaveMarkRequest {
  const mark = expectMark(decodeHtmlState(marker), marker, review.kind)
  return {
    kind: "html",
    author: "agent",
    sideId: mark.sideId,
    width: mark.width,
    ...area("x" in mark ? mark : fullElement),
    note: mark.note,
    ...colorField(mark),
    ...htmlFields(mark.anchor.selector),
  }
}

function imageRequest(review: ReviewTarget, marker: InputMark): SaveMarkRequest {
  const mark = expectMark(decodeSideImage(marker), marker, review.kind)
  if (review.kind === "html" || review.kind === "text" || review.kind === "video" ||
    review.kind === "variants" || review.kind === "batch") return mismatch(marker, review.kind)
  return {
    kind: review.kind,
    author: "agent",
    sideId: mark.sideId,
    width: mark.width,
    ...area(mark),
    note: mark.note,
    ...colorField(mark),
  }
}

function batchRequest(review: ReviewTarget, marker: InputMark): SaveMarkRequest {
  const mark = expectMark(decodeFrameImage(marker), marker, review.kind)
  return {
    kind: "batch",
    author: "agent",
    frameId: mark.frameId,
    ...area(mark),
    note: mark.note,
    ...colorField(mark),
  }
}

export function saveMarkRequest(review: ReviewTarget, marker: InputMark): SaveMarkRequest {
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
