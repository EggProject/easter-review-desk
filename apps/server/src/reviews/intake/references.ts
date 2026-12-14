import type { UploadMeta } from "@easter-review-desk-mcp/contract/http/reviews/requests"

export const picturesIn = ({ sides, options, frames, current }: UploadMeta) => [
  ...(sides ?? []).flatMap(({ images }) => images),
  ...(options ?? []).flatMap(({ image }) => image === undefined ? [] : [image]),
  ...(frames ?? []).map(({ image }) => image),
  ...(current === undefined ? [] : [current]),
]

type Bundle = NonNullable<UploadMeta["html"]>

const entriesIn = ({ states }: Bundle) => states.map(({ folder, entry }) =>
  folder === "" || folder === "." ? entry : `${folder.replace(/\/+$/, "")}/${entry}`,
)

export const namesIn = (meta: UploadMeta): ReadonlySet<string> => new Set([
  ...picturesIn(meta).map(({ path }) => path),
  ...(meta.html === undefined ? [] : entriesIn(meta.html)),
  ...(meta.options ?? []).flatMap(({ bundle }) => bundle === undefined ? [] : entriesIn(bundle)),
  ...(meta.src === undefined ? [] : [meta.src]),
])
