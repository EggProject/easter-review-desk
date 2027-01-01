import { collectOperations } from "@easter-review-desk/hyper-transport/operations"
import { apiRoutes } from "@easter-review-desk/hyper-transport/routes"
import { HttpServer } from "effect/http"
import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { mkdtempDisposableSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import * as files from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { writeDocument } from "../../scripts/openapi/write.ts"
import { expect, it } from "@effect/vitest"
import { vi } from "vitest"
import { Effect, JsonPointer, Layer, Predicate } from "effect"
import { HttpApi, HttpApiSchema, OpenApi } from "effect/http-api"
import { ReviewDeskApi } from "@easter-review-desk/http-contract/http-contract"
import { serializeOpenApi } from "@easter-review-desk/http-contract/openapi/serialize"

vi.mock("node:fs/promises", async (original) => ({
  ...await original<typeof import("node:fs/promises")>(),
}))

const expectedRoutes = [
  "GET /api/decisions",
  "GET /api/decisions/{decisionId}",
  "GET /api/events",
  "POST /api/events/arrival",
  "GET /api/events/arrival/{reviewId}",
  "GET /api/media/{key}",
  "POST /api/reviews",
  "GET /api/reviews/{reviewId}",
  "POST /api/reviews/{reviewId}/annotation",
  "POST /api/reviews/{reviewId}/comments",
  "POST /api/reviews/{reviewId}/decisions",
  "PATCH /api/reviews/{reviewId}/frames/{frameId}",
  "POST /api/reviews/{reviewId}/frames/finish",
  "POST /api/reviews/{reviewId}/markers",
  "DELETE /api/reviews/{reviewId}/markers/{markerId}",
  "PATCH /api/reviews/{reviewId}/markers/{markerId}",
  "POST /api/reviews/{reviewId}/withdrawal",
  "POST /api/sessions",
  "GET /api/sessions/{sessionId}",
  "GET /api/sessions/{sessionId}/reviews",
  "POST /api/submissions",
  "PATCH /api/submissions/{submissionId}/assignment",
  "POST /api/tasks",
  "GET /api/tasks/{taskId}",
  "POST /api/tasks/{taskId}/cancel",
]

const methods = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const

it("matches the checked-in bytes and declares OpenAPI 3.1", () => {
  const document = OpenApi.fromApi(ReviewDeskApi)
  expect(document.openapi).toBe("3.1.0")
  const checkedIn = readFileSync(new URL(contractConfig.openApiOutput, import.meta.url))
  expect(Buffer.from(serializeOpenApi(document)).equals(checkedIn)).toBe(true)
})

it.live("replaces a stale document with the exact published bytes", () => Effect.promise(async () => {
  using directory = mkdtempDisposableSync(join(tmpdir(), "review-desk-openapi-"))
  const output = join(directory.path, "openapi.json")
  const published = readFileSync(new URL("../../openapi.json", import.meta.url))
  writeFileSync(output, Buffer.concat([published, Buffer.from("\n")]))
  expect(readFileSync(output).equals(published)).toBe(false)
  await writeDocument(pathToFileURL(join(directory.path, "scripts/openapi/write.ts")))
  expect(readFileSync(output).equals(published)).toBe(true)
  expect(readdirSync(directory.path)).toEqual(["openapi.json"])
}))

it.live("keeps the existing document and removes a partial write on failure", () => Effect.promise(async () => {
  using directory = mkdtempDisposableSync(join(tmpdir(), "review-desk-openapi-"))
  const output = join(directory.path, "openapi.json")
  writeFileSync(output, "previous")
  const failure = new Error("Interrupted write")
  const writeFile = files.writeFile
  using partialWrite = vi.spyOn(files, "writeFile")
  partialWrite.mockImplementationOnce(async (path, _, options) => {
    await writeFile(path, "{", options)
    throw failure
  })
  const entry = pathToFileURL(join(directory.path, "scripts/openapi/write.ts"))
  await expect(writeDocument(entry)).rejects.toBe(failure)
  expect(readFileSync(output, "utf8")).toBe("previous")
  expect(readdirSync(directory.path)).toEqual(["openapi.json"])
}))

it("lists every declared method and route once with its request and response media types", () => {
  const document = OpenApi.fromApi(ReviewDeskApi)
  const actual = Object.entries(document.paths).flatMap(([path, item]) =>
    Object.keys(item).map((method) => `${method.toUpperCase()} ${path}`),
  )
  expect(actual.sort()).toStrictEqual([...expectedRoutes].sort())

  const declared: Array<string> = []
  HttpApi.reflect(ReviewDeskApi, {
    onGroup() {},
    onEndpoint({ group, endpoint, successes, errors }) {
      const path = endpoint.path.replace(/:(\w+)/g, "{$1}")
      const route = `${endpoint.method} ${path}`
      declared.push(route)
      const method = methods.find((key) => key.toUpperCase() === endpoint.method)
      const operation = method === undefined ? undefined : document.paths[path]?.[method]
      expect(operation?.operationId, route).toBe(`${group.identifier}.${endpoint.identifier}`)
      expect(Object.keys(operation?.requestBody?.content ?? {}).sort(), route).toStrictEqual(
        Array.from(endpoint.payload.values(), ({ encoding }) => encoding.contentType).sort(),
      )
      const responses = Object.fromEntries(Object.entries(operation?.responses ?? {})
        .map(([status, response]) => [status, Object.keys(response.content ?? {}).sort()]))
      const expectedResponses = Object.fromEntries([...successes, ...errors].map(([status, schemas]) => {
        const contentTypes = schemas.flatMap((schema) => {
          const body = HttpApiSchema.isWithHeaders(schema) ? schema.schema : schema
          return HttpApiSchema.isNoContent(body.ast) ? [] : [HttpApiSchema.getResponseEncodingSchema(schema).contentType]
        })
        return [status, [...new Set(contentTypes)].sort()]
      }))
      // Reflection groups buffered responses by status and leaves stream schemas on the endpoint.
      if (route === "GET /api/events") {
        const streamTypes = Array.from(endpoint.success, (schema) =>
          Predicate.hasProperty(schema, "contentTypes") ? schema.contentTypes : undefined,
        )
        expect(streamTypes).toStrictEqual([["text/event-stream"]])
        expectedResponses[200] = ["text/event-stream"]
      }
      expect(responses, route).toStrictEqual(expectedResponses)
    },
  })
  expect(declared.sort()).toStrictEqual([...expectedRoutes].sort())
})

it("describes multipart uploads, binary media and the event stream", () => {
  const { paths } = OpenApi.fromApi(ReviewDeskApi)
  const upload = paths["/api/reviews"]?.post?.requestBody?.content["multipart/form-data"]
  const responses = paths["/api/reviews"]?.post?.responses
  expect(responses?.[400]?.content?.["application/problem+json"]).toBeDefined()
  expect(responses?.[422]?.content?.["application/json"]?.schema)
    .toStrictEqual({ $ref: "#/components/schemas/UploadRefusedEncoded" })
  expect(upload?.schema).toMatchObject({
    type: "object",
    properties: {
      meta: {
        contentSchema: {
          properties: {
            src: {
              type: "string",
              description: "For video, omit only for one raw file of at most 5 MB (5,000,000 bytes) to use its filename. When present, supply a non-blank exact filename, or the exact member path for a ZIP.",
            },
          },
          required: ["sessionId", "title", "question", "kind", "issueKey", "page", "tags"],
        },
      },
      file: {
        anyOf: [
          { type: "string", format: "binary" },
          {
            type: "array",
            prefixItems: [{ type: "string", format: "binary" }],
            minItems: 1,
            items: { type: "string", format: "binary" },
          },
          { type: "null" },
        ],
      },
    },
    required: ["meta"],
  })
  const success = paths["/api/reviews"]?.post?.responses[200]?.content?.["application/json"]?.schema
  expect(success).toMatchObject({
    required: ["reviewId", "round", "warnings", "earlierDecisions"],
    properties: { reviewId: {}, round: {}, warnings: {}, earlierDecisions: {}, summary: {} },
  })
  expect(success).not.toHaveProperty("properties.delivery")
  const media = paths["/api/media/{key}"]?.get?.responses
  for (const status of [200, 206]) {
    expect(media?.[status]?.content?.["application/octet-stream"]?.schema)
      .toStrictEqual({ type: "string", format: "binary" })
  }
  const stream = paths["/api/events"]?.get?.responses[200]?.content?.["text/event-stream"]
  expect(stream?.["x-effect-stream"]?.encoding).toBe("sse")
})

function checkReferences(document: OpenApi.OpenAPISpec, node: unknown): void {
  if (!Predicate.isObjectOrArray(node)) return
  const entries: ReadonlyArray<readonly [string, unknown]> = Object.entries(node)
  for (const [key, value] of entries) {
    if (key === "$ref") {
      const tokens = Predicate.isString(value) ? JsonPointer.parseUriFragment(value) : undefined
      const target = tokens?.reduce<unknown>((current, token) =>
        Predicate.hasProperty(current, token) && Object.hasOwn(current, token) ? current[token] : undefined, document)
      expect(target, Predicate.isString(value) ? value : "Invalid schema reference").toBeDefined()
    } else {
      checkReferences(document, value)
    }
  }
}

it("declares the review conflict response for cancellation of a closed task", () => {
  const { paths } = OpenApi.fromApi(ReviewDeskApi)
  const cancel = paths["/api/tasks/{taskId}/cancel"]?.post?.responses
  const decisionConflict = paths["/api/reviews/{reviewId}/decisions"]?.post?.responses[409]
  expect(decisionConflict?.content?.["application/json"]).toBeDefined()
  expect(cancel?.[409]).toStrictEqual(decisionConflict)
})

it("declares submission validation, forbidden targets and a missing submission for assignment", () => {
  const { paths, components } = OpenApi.fromApi(ReviewDeskApi)
  const submit = paths["/api/submissions"]?.post?.responses
  const assign = paths["/api/submissions/{submissionId}/assignment"]?.patch?.responses
  expect(Object.keys(submit ?? {})).toStrictEqual(["200", "400", "403"])
  expect(submit?.[403]).toStrictEqual({ description: "Forbidden" })
  expect(Object.keys(assign ?? {})).toStrictEqual(["200", "404"])
  expect(submit?.[400]?.content?.["application/json"]?.schema).toStrictEqual({
    $ref: "#/components/schemas/SubmissionInputRefusedEncoded",
  })
  expect(assign?.[404]?.content?.["application/json"]?.schema).toStrictEqual({
    $ref: "#/components/schemas/effect_HttpApiError_NotFoundEncoded",
  })
  expect(components.schemas.SubmissionInputRefusedEncoded).toMatchObject({
    properties: { reason: { enum: ["missing-or-invalid-screenshot", "empty-assignment-target"] } },
  })
  expect(components.schemas).not.toHaveProperty("SubmissionAssignmentRefusedEncoded")
})

it("resolves every schema reference in the document", () => {
  const document = OpenApi.fromApi(ReviewDeskApi)
  checkReferences(document, document)
})

it("describes ID-only session announcement and reading with their typed refusals", () => {
  const { paths } = OpenApi.fromApi(ReviewDeskApi)
  const announce = paths["/api/sessions"]?.post
  const read = paths["/api/sessions/{sessionId}"]?.get
  const bodySchema = {
    type: "object",
    additionalProperties: false,
    properties: { id: { type: "string" } },
    required: ["id"],
  }
  expect(announce?.parameters).toStrictEqual([])
  expect(announce?.requestBody).toStrictEqual({
    required: true,
    content: { "application/json": { schema: bodySchema } },
  })
  expect(read?.requestBody).toBeUndefined()
  expect(read?.parameters).toStrictEqual([{
    name: "sessionId", in: "path", required: true, schema: { type: "string", minLength: 1 },
  }])
  for (const operation of [announce, read]) {
    expect(operation?.responses[200]?.content).toStrictEqual({ "application/json": { schema: bodySchema } })
  }
  expect(Object.keys(announce?.responses ?? {})).toStrictEqual(["200", "400"])
  expect(Object.keys(read?.responses ?? {})).toStrictEqual(["200", "404"])
  expect(announce?.responses[400]?.content).toStrictEqual({
    "application/json": { schema: { $ref: "#/components/schemas/SessionIdRequiredEncoded" } },
  })
  expect(read?.responses[404]?.content).toStrictEqual({
    "application/json": { schema: { $ref: "#/components/schemas/SessionNotFoundEncoded" } },
  })
})

it("declares only the reachable request decoding errors for event and query operations", () => {
  const { paths } = OpenApi.fromApi(ReviewDeskApi)
  expect(paths["/api/events/arrival"]?.post?.responses[400]).toStrictEqual({ description: "BadRequest" })
  expect(paths["/api/decisions"]?.get?.responses[400]).toStrictEqual({ description: "BadRequest" })
  expect(Object.keys(paths["/api/events"]?.get?.responses ?? {})).toStrictEqual(["200"])
  expect(Object.keys(paths["/api/sessions/{sessionId}/reviews"]?.get?.responses ?? {})).toStrictEqual(["200"])
})

it.live("checks the operations installed by the production handlers against the complete published contract", () =>
  Effect.scoped(Effect.gen(function* () {
    using directory = mkdtempDisposableSync(join(tmpdir(), "review-desk-registration-"))
    const handlers = yield* collectOperations(apiRoutes(directory.path).pipe(Layer.provide(HttpServer.layerServices)))
    const actual = handlers.map(({ method, path }) => method + " " + path.replace(/:(\w+)/g, "{$1}").replace(/\/$/, ""))
    expect(actual.sort()).toStrictEqual([...expectedRoutes].sort())
    const document = OpenApi.fromApi(ReviewDeskApi)
    const published = readFileSync(new URL("../../openapi.json", import.meta.url), "utf8")
    expect(serializeOpenApi(document)).toBe(published)
    for (const route of actual) {
      const [method, path] = route.split(" ")
      if (!method || !path) throw new Error("Missing registered method or path")
      const operation = document.paths[path]
      expect(operation, route).toHaveProperty(method.toLowerCase())
    }
  })))
