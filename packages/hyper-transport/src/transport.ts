import { SubmissionPrincipal } from "@easter-review-desk/identity/principal"
import { Cause, Effect } from "effect"
import { HttpEffect, HttpMiddleware, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { checkWriteHeaders } from "./http/desk-routes.ts"
import type { Operation } from "./operations.ts"
import { apiPrefix } from "./runtime/request-trust.ts"

export const respond = Effect.fnUntraced(function* <R>(
  route: Operation<R>, request: Request, params: Readonly<Record<string, string>>, principal: "desk" | "extension", disableLogger: boolean,
) {
  const run = route.path.startsWith(apiPrefix)
    ? Effect.flatMap(checkWriteHeaders, (response) => response === undefined ? route.handler : Effect.succeed(response))
    : route.handler
  let errorKind: "defect" | "failure" | undefined
  const operation = (route.uninterruptible ? run : Effect.interruptible(run)).pipe(
    Effect.onError((cause) => {
      if (Cause.hasDies(cause)) errorKind = "defect"
      else if (Cause.hasFails(cause)) errorKind = "failure"
      return Effect.void
    }),
  )
  let result: Response | undefined
  yield* HttpEffect.toHandled(operation, (_, response) =>
    Effect.contextWith((context) => {
      const withoutBody = request.method === "HEAD"
      const output = HttpServerResponse.omitsBody(response, withoutBody)
        ? response : HttpEffect.scopeTransferToStream(response)
      result = HttpServerResponse.toWeb(output, { withoutBody, context, signal: request.signal })
      return Effect.void
    }), disableLogger ? HttpMiddleware.withLoggerDisabled : HttpMiddleware.logger).pipe(
      Effect.provideService(HttpServerRequest.HttpServerRequest, HttpServerRequest.fromWeb(request)),
      Effect.provideService(HttpServerRequest.ParsedSearchParams, HttpServerRequest.searchParamsFromURL(new URL(request.url))),
      Effect.provideService(HttpRouter.RouteContext, { params, route }),
      Effect.provideService(SubmissionPrincipal, principal),
    )
  if (!result) return yield* Effect.die(new Error("HTTP operation completed without a response"))
  if (result.status === 500 && errorKind !== undefined) {
    yield* Effect.logError("HTTP operation failed").pipe(
      Effect.annotateLogs({
        method: route.method,
        route: route.path,
        status: result.status,
        errorKind,
      }),
    )
  }
  return result
})
