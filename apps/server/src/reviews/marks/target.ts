import type { MarkPicture } from "@easter-review-desk-mcp/contract/domain/mark"
import type { SaveMarkRequest, UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"
import { Effect } from "effect"
import type { PixelArea } from "../../media/images/area.ts"
import { MarkRefusal } from "./errors.ts"
import type { MarkRound } from "./rounds.ts"

type Target =
  | { readonly type: "image"; readonly name: string; readonly area: PixelArea }
  | { readonly type: "html"; readonly picture: MarkPicture | undefined; readonly htmlPage: string }
  | { readonly type: "text" | "video" }

const badTarget = () => new MarkRefusal({ reason: "kind" })

const inside = ({ x, y, w, h }: Pick<SaveMarkRequest, "x" | "y" | "w" | "h">) =>
  w > 0 && h > 0 && x + w <= 1 + Number.EPSILON && y + h <= 1 + Number.EPSILON

type HtmlBundle = NonNullable<UploadMeta["html"]>

const htmlTarget = (
  mark: SaveMarkRequest,
  state: HtmlBundle["states"][number] | undefined,
  media: MarkRound["media"],
  agentAnnotation: boolean,
) => {
  const { anchor, width, picture } = mark
  if (state === undefined || !anchor?.selector.trim() || !inside(mark) ||
    (!agentAnnotation && (picture === undefined || width === undefined)) ||
    (width !== undefined && (!Number.isSafeInteger(width) || width < 1))) return undefined

  const folder = state.folder === "." ? "" : state.folder.replace(/\/+$/, "")
  const prefix = folder ? `${folder}/` : ""
  const htmlPage = mark.htmlPage ?? `${prefix}${state.entry}`
  if (!htmlPage.startsWith(prefix) || !/\.html?$/i.test(htmlPage) ||
    !media.files.some(({ path }) => path === htmlPage)) return undefined
  return { type: "html", picture, htmlPage } as const
}

export const resolveTarget = Effect.fnUntraced(function* (
  { content, media }: MarkRound,
  mark: SaveMarkRequest,
  agentAnnotation: boolean = false,
): Effect.fn.Return<Target, MarkRefusal> {
  if (content.kind !== mark.kind) return yield* badTarget()
  if (mark.kind === "text") {
    const passage = mark.passage
    const text = passage === undefined ? undefined : content[passage.side]?.text
    if (passage === undefined || text === undefined || !Number.isSafeInteger(passage.start) ||
      !Number.isSafeInteger(passage.end) || passage.start < 0 || passage.end <= passage.start ||
      passage.end > text.length || text.slice(passage.start, passage.end) !== passage.quote) return yield* badTarget()
    return { type: "text" }
  }
  if (mark.kind === "video") {
    if (mark.time === undefined || !Number.isFinite(mark.time) || mark.time < 0 ||
      ((mark.w !== 0 || mark.h !== 0) && !inside(mark))) return yield* badTarget()
    return { type: "video" }
  }
  if (mark.kind === "html") {
    const target = htmlTarget(mark, content.html?.states[mark.sideId === "b" ? 1 : 0], media, agentAnnotation)
    if (target === undefined) return yield* badTarget()
    return target
  }
  const option = mark.kind === "variants" ? content.options?.find(({ id }) => id === mark.optionId) : undefined
  if (option?.bundle !== undefined && option.image === undefined) {
    const target = htmlTarget(mark, option.bundle.states[0], media, agentAnnotation)
    if (target === undefined) return yield* badTarget()
    return target
  }

  if (mark.anchor !== undefined || mark.picture !== undefined || mark.htmlPage !== undefined || !inside(mark)) {
    return yield* badTarget()
  }
  const image = mark.kind === "batch" ? content.frames?.find(({ id }) => id === mark.frameId)?.image
    : mark.kind === "variants" ? option?.image
    : content.sides?.find(({ id }) => id === mark.sideId)?.images.find(({ width }) => width === mark.width)
  if (image === undefined || (mark.width !== undefined && image.width !== mark.width)) return yield* badTarget()
  const size = media.pictures.find(({ path }) => path === image.path)
  const file = media.files.find(({ path }) => path === image.path)
  if (size === undefined || file === undefined) return yield* badTarget()

  const left = Math.round(mark.x * size.measuredWidth)
  const top = Math.round(mark.y * size.height)
  const area = {
    left, top,
    width: Math.round((mark.x + mark.w) * size.measuredWidth) - left,
    height: Math.round((mark.y + mark.h) * size.height) - top,
  }
  if (area.width < 1 || area.height < 1) return yield* badTarget()
  return { type: "image", name: file.name, area }
})
