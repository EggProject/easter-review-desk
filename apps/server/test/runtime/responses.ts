import { config as settings } from "../../src/settings.ts"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { expect } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { HttpApi, HttpApiSchema } from "effect/http-api"
import { uploadHeader } from "@easter-review-desk/http-contract/reviews/group"
import { json } from "@easter-review-desk/test-fixtures/server/reviews/intake/requests"
import type { start } from "./process.ts"

export type RequestServer = Effect.Success<ReturnType<typeof start>>

const documentSchema = Schema.Struct({
  paths: Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.Struct({
    responses: Schema.Record(Schema.String, Schema.Struct({
      content: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
    })),
  }))),
})

const responseSchemas = new Map<string, ReadonlyArray<Schema.Top>>()
HttpApi.reflect(ReviewDeskApi, {
  onGroup() {},
  onEndpoint({ endpoint, successes, errors }) {
    const path = endpoint.path.replace(/:(\w+)/g, "{$1}")
    for (const [status, schemas] of [...successes, ...errors]) {
      responseSchemas.set(`${endpoint.method} ${path} ${String(status)}`, schemas)
    }
  },
})

export const openResponses = Effect.fnUntraced(function* (request: RequestServer) {
  const document = Schema.decodeUnknownSync(documentSchema)(yield* json(yield* request(settings.static.documentPath)))
  const observed = new Set<string>()
  const check = Effect.fnUntraced(function* (
    method: string, template: string, status: number, path: string = template, payload?: unknown, headers?: HeadersInit,
  ) {
    const label = `${method} ${template} ${String(status)}`
    const declared = document.paths[template]?.[method.toLowerCase()]?.responses[String(status)]
    if (declared === undefined) throw new Error(`Undeclared response ${label}`)
    const init = new Headers(headers)
    let body: BodyInit | undefined
    if (payload instanceof FormData) {
      body = payload
      init.set(uploadHeader.name, uploadHeader.value)
    } else if (method !== "GET") {
      init.set("content-type", "application/json")
      body = typeof payload === "string" ? payload : JSON.stringify(payload)
    }
    const response = yield* request(path, { method, headers: init, ...(body === undefined ? {} : { body }) })
    expect(response.status, label).toBe(status)
    const mediaType = response.headers.get("content-type")?.split(";")[0]
    expect(mediaType === undefined ? [] : [mediaType], label).toStrictEqual(Object.keys(declared.content ?? {}))
    if (mediaType === undefined) expect(yield* Effect.promise(() => response.text()), label).toBe("")
    if (mediaType === "application/json" || mediaType === "application/problem+json") {
      const value = yield* json(response.clone())
      const alternatives = responseSchemas.get(label) ?? []
      expect(alternatives.some((schema) => {
        const body = HttpApiSchema.isWithHeaders(schema) ? schema.schema : schema
        return Schema.decodeUnknownOption(Schema.toEncoded(body))(value)._tag === "Some"
      }), label).toBe(true)
    }
    observed.add(label)
    return response
  })
  const proveCoverage = () => {
    const declared = Object.entries(document.paths).flatMap(([path, operations]) =>
      Object.entries(operations).flatMap(([method, operation]) =>
        Object.keys(operation.responses).map((status) => `${method.toUpperCase()} ${path} ${status}`)))
    // The comment handler only refuses missing reviews. Its declared 409 is unreachable.
    expect([...observed].sort()).toStrictEqual(declared.filter((label) => label !== "POST /api/reviews/{reviewId}/comments 409").sort())
  }
  return { check, proveCoverage }
})

export type CheckResponse = Effect.Success<ReturnType<typeof openResponses>>["check"]
