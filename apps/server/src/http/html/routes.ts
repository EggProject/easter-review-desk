import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { FrameBinding, frameBindingPath, frameReceiptLimit } from "@easter-review-desk-mcp/contract/frame/messages"
import { ByteSize, Effect, Layer, Schema } from "effect"
import { HttpIncomingMessage, HttpRouter, HttpServerResponse } from "effect/http"
import { readBundleFile } from "../../html/bundle-file.ts"
import { frameDocument } from "../../html/frame-document.ts"

const params = Schema.Struct({
  reviewId: Schema.NonEmptyString,
  round: Schema.NumberFromString.check(Schema.isInt(), Schema.isGreaterThan(0)),
  "*": Schema.NonEmptyString,
})

export const htmlRoutes = (folder: string, deskAddress: URL) => {
  const deskOrigin = deskAddress.origin
  const key = randomBytes(32)
  const sign = ({ reviewId, round, path, token }: Omit<FrameBinding, "proof">) =>
    createHmac("sha256", key).update(JSON.stringify([reviewId, round, path, token])).digest()
  const verify = Schema.decodeUnknownOption(Schema.fromJsonString(FrameBinding))
  const bindingRoute = HttpRouter.add("POST", frameBindingPath, (request) => Effect.gen(function* () {
    if (request.headers.origin !== deskOrigin) return HttpServerResponse.empty({ status: 403 })
    const body = yield* request.text.pipe(
      // The request body is bounded before the JSON parser reads it.
      Effect.provideService(HttpIncomingMessage.MaxBodySize, ByteSize.bytes(frameReceiptLimit)),
      // Only the size rejection is a refused receipt; any other read failure is a server error.
      Effect.catchIf(
        (error) => error.reason._tag === "RequestParseError" && error.reason.reason === "BodyTooLarge",
        () => Effect.succeed(undefined),
      ),
    )
    const binding = body === undefined ? undefined : verify(body)
    const valid = binding?._tag === "Some" &&
      timingSafeEqual(sign(binding.value), Buffer.from(binding.value.proof, "hex"))
    return HttpServerResponse.empty({
      status: valid ? 204 : 400,
      headers: { "access-control-allow-origin": deskOrigin, "cache-control": "no-store", vary: "Origin" },
    })
  }))
  const bundleRoute = HttpRouter.add("GET", "/html/:reviewId/:round/*", (request) => Effect.gen(function* () {
    const { reviewId, round, "*": path } = yield* HttpRouter.schemaPathParams(params)
    const { body, contentType } = yield* readBundleFile(folder, reviewId, round, path)
    const framed = contentType.split(";", 1)[0] === "text/html" &&
      request.headers["sec-fetch-dest"] === "iframe"
    let content: Uint8Array = body
    if (framed) {
      const identity = { reviewId, round, path, token: randomBytes(16).toString("hex") }
      content = frameDocument(body, deskOrigin, { ...identity, proof: sign(identity).toString("hex") })
    }
    return HttpServerResponse.uint8Array(content, {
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
  return Layer.merge(bundleRoute, bindingRoute)
}
