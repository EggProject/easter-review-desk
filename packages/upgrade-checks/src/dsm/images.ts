import { Effect, Option, Schema } from "effect"
import { waitFor } from "../deploy/wait.ts"
import { Deployment, say, sharePath } from "@easter-review-desk/deployment-settings/deployment-settings"
import { apis } from "./apis.ts"
import { Dsm } from "./client.ts"
import { dsmCodes } from "./envelope.ts"
import { DsmRefused, DsmUnexpected } from "./errors.ts"

const decodeImages = Schema.decodeUnknownEffect(Schema.Struct({
  images: Schema.optional(Schema.Array(Schema.Struct({ repository: Schema.String, tags: Schema.optional(Schema.Array(Schema.String)) }))),
}))

// Whether every image (repository:tag) is already in the Container Manager.
export const imagesPresent = Effect.fnUntraced(function* (images: readonly string[]) {
  const step = "image-lista"
  const data = yield* Dsm.use((dsm) => dsm.call(step, apis.image, "list", { limit: "-1", offset: "0", show_dsm: "false" }))
  const listed = (yield* decodeImages(data).pipe(Effect.mapError((cause) => new DsmUnexpected({ step, cause })))).images ?? []
  return images.every((image) => {
    const [repository, tag] = image.split(":")
    return listed.some((entry) => entry.repository === repository && (entry.tags ?? []).includes(tag ?? ""))
  })
})

// Imports the uploaded archive. Code 117 means the DSM is busy and the import goes on in the background.
export const importImages = Effect.fnUntraced(function* (archive: string, images: readonly string[]) {
  const step = "image importálása"
  yield* say(`Image importálása: ${images.join(", ")}`)
  const answer = yield* Dsm.use((dsm) => dsm.request(step, apis.image, "import", { path: JSON.stringify(sharePath(archive)) }))
  if (answer.success) return
  if (answer.error?.code !== dsmCodes.busy) {
    return yield* new DsmRefused({ step, ...(answer.error && { code: answer.error.code }) })
  }
  yield* say(`A DSM ${String(dsmCodes.busy)}-es kódot adott (a rendszer foglalt): az import a háttérben fut, várok az image megjelenésére.`)
  const { config } = yield* Deployment
  yield* waitFor("az importált image megjelenése", config.waits.image,
    imagesPresent(images).pipe(Effect.map((present) => present ? Option.some(true) : Option.none())))
  yield* say("Az image megjelent.")
})
