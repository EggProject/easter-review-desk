import type { HtmlBundle, Shot } from "@easter-review-desk-mcp/contract/domain/media"
import type { Option } from "@easter-review-desk-mcp/contract/domain/review"
import type { MarkRound } from "../reviews/marks/rounds.ts"

const sideIds = ["a", "b"] as const

export const roundMedia = (media: MarkRound["media"], at: string, key: string) => {
  const mediaUrl = (name: string) => `/api/media/${encodeURIComponent(name)}`
  const source = (path: string) => {
    const file = media.files.find((entry) => entry.path === path)
    if (file === undefined) throw new Error(`Missing stored media for ${key}: ${path}`)
    return mediaUrl(file.name)
  }
  const shot = (id: string, { path, width, commit }: NonNullable<MarkRound["content"]["current"]>): Shot => {
    const picture = media.pictures.find((entry) => entry.path === path)
    if (picture === undefined) throw new Error(`Missing stored picture measurements for ${key}: ${path}`)
    return { id, src: source(path), width, commit, measuredWidth: picture.measuredWidth, height: picture.height, capturedAt: at }
  }
  return { mediaUrl, source, shot }
}

export const reviewContent = ({ content, media }: MarkRound, at: string, key: string) => {
  const { mediaUrl, source, shot } = roundMedia(media, at, key)
  const bundle = ({ flavor, widths }: NonNullable<typeof content.html>, id: string, folder: string, entry: string): HtmlBundle => {
    const prefix = folder === "" || folder === "." ? "" : `${folder.replace(/\/+$/, "")}/`
    return {
      id, flavor, entry, widths,
      files: Object.fromEntries(media.files.filter(({ path }) => path.startsWith(prefix))
        .map(({ path, name }) => [path.slice(prefix.length), mediaUrl(name)])),
    }
  }
  const options = (content.options ?? []).map(({ image, bundle: upload, ...option }): Option => {
    const state = upload?.states[0]
    return {
      ...option,
      ...(image === undefined ? {} : { shot: shot(option.id, image) }),
      ...(upload === undefined || state === undefined ? {} : {
        bundle: bundle(upload, `${key}/${option.id}`, state.folder, state.entry),
      }),
    }
  })
  const sides = content.sides?.map(({ id, label, images }) => ({
    id, label, shots: images.map((image) => shot(`${id}/${image.path}`, image)),
  }))
  const panes = content.html?.states.map(({ label, folder, entry }, index) => {
    const id = sideIds[index]
    if (id === undefined || content.html === undefined) throw new Error(`Invalid stored HTML pane for ${key}`)
    return { id, label, bundle: bundle(content.html, `${key}/${id}`, folder, entry) }
  })
  return {
    options, sides, panes, before: content.before, after: content.after,
    src: content.src === undefined ? undefined : source(content.src),
    ...(content.current === undefined ? {} : { current: shot("current", content.current) }),
  }
}
