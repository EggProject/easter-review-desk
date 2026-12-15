import { Effect } from "effect"
import type { QueryRequest } from "../../../../apps/server/test/queries/http.ts"
import type { uploadReview } from "../../../../apps/server/test/queries/seed.ts"
import { decodeDecision } from "../../../../apps/server/test/reviews/batch/requests.ts"
import { hash, member, picture, zipFile } from "../../../../apps/server/test/reviews/intake/assets.ts"
import { base, form, upload } from "../../../../apps/server/test/reviews/intake/requests.ts"
import { prototypePictures } from "./cases.ts"

type UploadMeta = Parameters<typeof uploadReview>[2]
type DecisionRequest = Pick<Effect.Success<ReturnType<typeof decodeDecision>>, "outcome" | "optionId" | "note">

const firstOption = {
  id: "keep", label: "Maradjon a méret", description: "Maradjon a beküldött változat.",
  recommended: true,
}

export const saveDecision = Effect.fnUntraced(function* (
  request: QueryRequest, id: string, payload: DecisionRequest, time: number,
) {
  const response = yield* request(`/api/reviews/${id}/decisions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  }, time)
  return yield* decodeDecision(response)
})

export const submitRound = Effect.fnUntraced(function* (
  folder: string, request: QueryRequest, kind: "before-after" | "html", n: 1 | 2, reviewId?: string,
) {
  const original = n === 1
  const isHtml = kind === "html"
  const title = isHtml ? "Kosár oldal: kattintható prototípus" : "Termékkártya: az ár mérete"
  const question = original
    ? isHtml ? "A mennyiség gombjai és az összesítő így működjenek?" : "Elfogadod a nagyobb árat a termékkártyán?"
    : isHtml ? "Az új kosárgomb így működjön?" : "A második kép nagyítása megfelelő?"
  const paths = isHtml ? ["a/index.html", "b/index.html"] : original ? prototypePictures : ["a.png", "b.png"]
  const sources = yield* Effect.forEach(paths, (path, index) => {
    if (isHtml) return Effect.succeed(Buffer.from(`<!doctype html><p>Round ${String(n)}, source ${path}</p>`))
    if (original) {
      return Effect.promise(async () => new Uint8Array(await Bun.file(
        new URL(`../../fixtures/prototype/media/${path}`, import.meta.url)
      ).arrayBuffer()))
    }
    return picture(390, 160 + index)
  })
  const archive = yield* zipFile(folder, paths.map((path, index) => {
    const source = sources[index]
    if (source === undefined) throw new Error(`Missing bytes for ${path}`)
    return member(path, source)
  }))
  const meta = {
    ...base, reviewId, sessionId: "s-w27", title, question, kind,
    options: [firstOption],
    ...(isHtml ? {
      html: {
        flavor: "mockup", widths: [390],
        states: [{ label: "Előtte", folder: "a", entry: "index.html" },
          { label: "Utána", folder: "b", entry: "index.html" }],
      },
    } : {
      sides: paths.map((path, index) => ({
        id: index === 0 ? "a" : "b", label: index === 0 ? "Előtte" : "Utána",
        images: [{ path, width: 390, commit: `round-${String(n)}` }],
      })),
    }),
  } satisfies UploadMeta
  const uploaded = yield* upload(request, form(meta, ["sources.zip", archive]), question)
  return { ...uploaded, question, hashes: sources.map(hash), option: firstOption }
})
