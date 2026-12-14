import { Effect, Schema } from "effect"
import { HttpRouter, HttpServerResponse } from "effect/http"
import { readBundleFile } from "../../html/bundle-file.ts"
import { frameDocument } from "../../html/frame-document.ts"

const params = Schema.Struct({
  reviewId: Schema.NonEmptyString,
  round: Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThan(0)),
  "*": Schema.NonEmptyString,
})

export const htmlRoutes = (folder: string, deskAddress: URL) => {
  const deskOrigin = deskAddress.origin
  return HttpRouter.add("GET", "/html/:reviewId/:round/*", (request) => Effect.gen(function* () {
    const { reviewId, round, "*": path } = yield* HttpRouter.schemaPathParams(params)
    const { body, contentType } = yield* readBundleFile(folder, reviewId, round, path)
    const framed = contentType.split(";", 1)[0] === "text/html" &&
      request.headers["sec-fetch-dest"] === "iframe"
    return HttpServerResponse.uint8Array(framed ? frameDocument(body, deskOrigin) : body, {
      contentType,
      headers: {
        "content-security-policy": "sandbox allow-scripts",
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        vary: "Sec-Fetch-Dest",
      },
    })
  }).pipe(
    Effect.catchTag("SchemaError", () => Effect.succeed(HttpServerResponse.empty({ status: 400 }))),
    Effect.catchTag("NotFound", () => Effect.succeed(HttpServerResponse.empty({ status: 404 }))),
  ))
}
