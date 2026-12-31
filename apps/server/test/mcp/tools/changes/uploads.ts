import type { UploadMeta } from "@easter-review-desk/http-contract/reviews/requests"
import { Effect } from "effect"
import { member, picture, zipFile } from "@easter-review-desk/test-fixtures/server/reviews/intake/assets"
import { base, form } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import { textItem } from "../../../reviews/marks/samples.ts"
import type { QueryRequest } from "./http.ts"
import { uploadAs } from "./seed.ts"

export function uploadPair(request: QueryRequest, folder: string, id: string, extra: Partial<UploadMeta> = {}) {
  return Effect.gen(function* () {
    const before = yield* picture(390, 10)
    const after = yield* picture(1280, 20)
    const archive = yield* zipFile(folder, [
      member("regi/390.png", before),
      member("uj/1280.png", after),
    ])
    const meta: UploadMeta = {
      ...base,
      kind: "before-after",
      sides: [
        { id: "a", label: "Régi", images: [{ path: "regi/390.png", width: 390, commit: "commit-old" }] },
        { id: "b", label: "Új", images: [{ path: "uj/1280.png", width: 1280, commit: "commit-new" }] },
      ],
      ...extra,
    }
    yield* uploadAs(request, id, meta, (value) => form(value, ["pair.zip", archive]))
  })
}

export function uploadText(request: QueryRequest, id: string, before = textItem.before.text) {
  return uploadAs(request, id, { ...textItem, before: { ...textItem.before, text: before } }, form)
}

export function uploadVideo(request: QueryRequest, id: string) {
  return uploadAs(request, id, { ...base, kind: "video", src: "card.mp4" }, (meta) =>
    form(meta, ["card.mp4", new Blob(["recording fixture"], { type: "video/mp4" })]))
}

export function uploadHtml(request: QueryRequest, folder: string, id: string) {
  return Effect.gen(function* () {
    const markup = Buffer.from('<button id="row-apron">Kosár</button>')
    const archive = yield* zipFile(folder, [
      member("before/cart.html", markup),
      member("after/cart.html", markup),
    ])
    const meta: UploadMeta = {
      ...base,
      kind: "html",
      html: {
        flavor: "prototype",
        widths: [390],
        states: [
          { label: "Előtte", folder: "before", entry: "cart.html" },
          { label: "Utána", folder: "after", entry: "cart.html" },
        ],
      },
    }
    yield* uploadAs(request, id, meta, (value) => form(value, ["cart.zip", archive]))
  })
}
