import { ReviewsGroup, uploadHeader } from "@easter-review-desk/http-contract/reviews/group"
import { Effect, Layer } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import type { HttpApi, HttpApiGroup } from "effect/http-api"

export const checkWriteHeaders = Effect.gen(function* () {
  const { headers, method } = yield* HttpServerRequest.HttpServerRequest
  if (method !== "POST" && method !== "PATCH" && method !== "DELETE") return undefined

  const { route } = yield* HttpRouter.RouteContext
  const mediaType = headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase()
  if (method === "POST" && route.path === ReviewsGroup.endpoints.upload.path) {
    if (mediaType !== "multipart/form-data") return HttpServerResponse.empty({ status: 415 })
    if (headers[uploadHeader.name] !== uploadHeader.value) return HttpServerResponse.empty({ status: 403 })
  } else if (mediaType !== "application/json") {
    return HttpServerResponse.empty({ status: 415 })
  }
  return undefined
})

const writeHeaders = HttpRouter.middleware((next) => Effect.flatMap(checkWriteHeaders, (response) =>
  response === undefined ? next : Effect.succeed(response))).layer

export const deskRoutes = <Groups extends HttpApiGroup.Constraint>(
  api: HttpApi.HttpApi<"review-desk", Groups>,
) => HttpApiBuilder.layer(api).pipe(Layer.provide(writeHeaders))
