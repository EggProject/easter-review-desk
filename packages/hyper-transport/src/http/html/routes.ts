import { type Settings, tokenBytes } from "../../config.ts"
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { FrameBinding, FrameRound, FrameToken, htmlBundleRoute, frameBindingPath, frameReceiptLimit } from "@easter-review-desk/frame-messages/frame-messages"
import { ByteSize, Effect, Schema } from "effect"
import { HttpIncomingMessage, HttpRouter, HttpServerResponse } from "effect/http"
import { readBundleFile } from "../../html/bundle-file.ts"
import { frameDocument } from "../../html/frame-document.ts"

// Keep frame protocol dependencies out of fixtures that never load HTML routes.
export const validateFrameSettings = Schema.decodeUnknownSync(Schema.Struct({
  frame: Schema.Struct({
    tokenBytes: tokenBytes.check(
      Schema.makeFilter((bytes) => Schema.is(FrameToken)("00".repeat(bytes)) || "Incompatible frame.tokenBytes")),
  }),
  static: Schema.Record(Schema.String, Schema.String).check(Schema.makeFilter((routes) =>
    !Object.values(routes).includes(frameBindingPath) || "Static path conflicts with frame binding")),
}))

const params = Schema.Struct({
  reviewId: Schema.NonEmptyString,
  round: Schema.String.check(Schema.isPattern(/^\d+$/)).pipe(Schema.decodeTo(Schema.NumberFromString), Schema.decodeTo(FrameRound)),
  "*": Schema.NonEmptyString,
})

export const htmlRoutes = (settings: Settings, folder: string, deskAddress: URL) => {
  validateFrameSettings(settings)
  const deskOrigin = deskAddress.origin
  const key = randomBytes(settings.frame.keyBytes)
  const sign = ({ reviewId, round, path, token }: Omit<FrameBinding, "proof">) =>
    createHmac("sha256", key).update(JSON.stringify([reviewId, round, path, token])).digest()
  const verify = Schema.decodeUnknownOption(Schema.fromJsonString(FrameBinding))
  const bindingRoute = HttpRouter.route("POST", frameBindingPath, (request) => Effect.gen(function* () {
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
      headers: { "access-control-allow-origin": deskOrigin, "access-control-allow-credentials": "true", "cache-control": settings.frame.cacheControl, vary: "Origin" },
    })
  }))
  const bundleRoute = HttpRouter.route("GET", htmlBundleRoute, (request) => Effect.gen(function* () {
    const { reviewId, round, "*": path } = yield* HttpRouter.schemaPathParams(params)
    const { body, contentType } = yield* readBundleFile(folder, reviewId, round, path)
    const framed = contentType.split(";", 1)[0] === "text/html" &&
      request.headers["sec-fetch-dest"] === "iframe"
    let content: Uint8Array = body
    if (framed) {
      const identity = { reviewId, round, path, token: randomBytes(settings.frame.tokenBytes).toString("hex") }
      content = frameDocument(body, deskOrigin, { ...identity, proof: sign(identity).toString("hex") })
    }
    return HttpServerResponse.uint8Array(content, {
      contentType,
      headers: {
        "content-security-policy": settings.frame.sandbox,
        "cache-control": settings.frame.cacheControl,
        "x-content-type-options": settings.frame.contentTypeOptions,
        vary: "Sec-Fetch-Dest",
      },
    })
  }).pipe(
    Effect.catchTag("SchemaError", () => Effect.succeed(HttpServerResponse.empty({ status: 400 }))),
    Effect.catchTag("NotFound", () => Effect.succeed(HttpServerResponse.empty({ status: 404 }))),
  ))
  return HttpRouter.addAll([bundleRoute, bindingRoute])
}
