import { bundlePath, htmlBundleRoute } from "@easter-review-desk/frame-messages/frame-messages"
import { uploadHeader } from "@easter-review-desk/http-contract/reviews/group"
import { expect, it } from "@effect/vitest"
import { Effect, Predicate, Schema } from "effect"
import { vi } from "vitest"
import settings from "@easter-review-desk/domain-schemas/config.json" with { type: "json" }
import { contractConfig, decodeContractConfig } from "@easter-review-desk/domain-schemas/config"
import { NormalizedCoordinate } from "@easter-review-desk/domain-schemas/mark"
import { BoundFrameReady, FrameRound, frameReceiptLimit } from "@easter-review-desk/frame-messages/frame-messages"

it.effect("requires every setting, rejects extra keys and freezes the decoded configuration", () => Effect.sync(() => {
  expect(contractConfig).toStrictEqual(settings)
  expect(Object.isFrozen(contractConfig)).toBe(true)
  for (const key of Object.keys(settings)) {
    const partial = Object.fromEntries(Object.entries(settings).filter(([field]) => field !== key))
    expect(() => decodeContractConfig(partial), key).toThrow()
    expect(() => decodeContractConfig({ ...settings, [key]: false }), key).toThrow()
  }
  for (const input of [null, [], "{}", { ...settings, unexpected: true }]) {
    expect(() => decodeContractConfig(input)).toThrow()
  }
}))

it.effect("rejects unsafe limits, unsupported versions, origins and destinations", () => Effect.sync(() => {
  for (const [field, values] of Object.entries({
    frameNameBytes: [0, 2 ** 16, 1.5],
    frameEscapeUnits: [5, 6.5, Number.MAX_SAFE_INTEGER],
    frameOverheadBytes: [203, Number.MAX_SAFE_INTEGER],
    envelopeIdLength: [0, -1, 0.1, "10", Infinity, Number.MAX_SAFE_INTEGER + 1],
    minHtmlPanes: [0, 3, 1.5],
    maxHtmlPanes: [0, 3, 1.5],
    openApiIndent: [-1, 11, 0.5],
    apiVersion: ["", "v1.2.3", "1.02.3"],
    taskVersion: ["1.0", "1.2.3-", "1.2.3 "],
    openApiVersion: ["3.0.0", "3.2.0", "3.1.3", "3.1", "3.1.0-rc"],
    reviewTestOrigin: ["invalid", "file:///tmp", "http://localhost:0", "https://a:b@host", "http://host/path",
      "http://host?", "http://host#fragment", "http://host:65536"],
    openApiOutput: [`../../openapi-${"x".repeat(255)}.json`, "/openapi.json", "../../../openapi.json", "../../package.json", "../../config.json",
      "../../openapi/../config.json", "../../openapi-%2f.json", "../../openapi.json?query", "file:///openapi.json"],
  })) {
    for (const value of values) {
      expect(() => decodeContractConfig({ ...settings, [field]: value }), field).toThrow()
    }
  }
  expect(() => decodeContractConfig({ ...settings, minHtmlPanes: 2, maxHtmlPanes: 1 })).toThrow()
  expect(() => decodeContractConfig({ ...settings, openApiIndent: 10, frameOverheadBytes: 204 })).not.toThrow()
}))

it.effect("keeps closed coordinates and positive safe frame rounds", () => Effect.sync(() => {
  expect([0, 0.5, 1].every(Schema.is(NormalizedCoordinate))).toBe(true)
  expect([-Number.EPSILON, 1 + Number.EPSILON, NaN, Infinity].some(Schema.is(NormalizedCoordinate))).toBe(false)
  expect([1, Number.MAX_SAFE_INTEGER].every(Schema.is(FrameRound))).toBe(true)
  expect([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1].some(Schema.is(FrameRound))).toBe(false)
}))

function checkReceipt(limit: number, ready: typeof BoundFrameReady) {
  const token = "a".repeat(32)
  const receipt = JSON.stringify({
    reviewId: "b".repeat(36), round: Number.MAX_SAFE_INTEGER, path: "x", token, proof: "c".repeat(64),
  }).padEnd(limit)
  const decode = Schema.decodeUnknownSync(ready)
  expect(decode({ desk: "ready", token, receipt }).receipt.path).toBe("x")
  expect(() => decode({ desk: "ready", token, receipt: receipt + " " })).toThrow()
}

it.effect("accepts a padded receipt through the configured length only", () => Effect.sync(() => {
  checkReceipt(frameReceiptLimit, BoundFrameReady)
}))

for (const count of [1, 2]) {
  it.effect(`builds wire schemas and OpenAPI for a pane count of ${String(count)}`, () => Effect.promise(async () => {
    const alternate = {
      ...settings, frameNameBytes: 32, frameEscapeUnits: 8, frameOverheadBytes: 204, envelopeIdLength: 7, taskVersion: "1.2.3-rc.1",
      minHtmlPanes: count, maxHtmlPanes: count, openApiIndent: 0, apiVersion: "1.2.3+build", openApiVersion: "3.1.1",
    }
    vi.resetModules()
    vi.doMock("@easter-review-desk/domain-schemas/config.json", () => ({ default: alternate }))
    try {
      const frame = await import("@easter-review-desk/frame-messages/frame-messages")
      checkReceipt(alternate.frameNameBytes * alternate.frameEscapeUnits + alternate.frameOverheadBytes, frame.BoundFrameReady)
      const { messageId } = await import("@easter-review-desk/extension-messages/envelope")
      const id = "x".repeat(alternate.envelopeIdLength)
      expect(Schema.is(messageId)(id)).toBe(true)
      expect(Schema.is(messageId)(id + "x")).toBe(false)
      const { TasksCancelResponse } = await import("@easter-review-desk/mcp-contract/tasks")
      const accepts = (version: string) => Schema.is(TasksCancelResponse)({
        jsonrpc: "2.0", id: 1, result: {
          resultType: "complete", _meta: { "io.modelcontextprotocol/serverInfo": { name: "review-desk", version } },
        },
      })
      expect(accepts(alternate.taskVersion)).toBe(true)
      expect(accepts("1.2.3")).toBe(false)
      const { Html } = await import("@easter-review-desk/domain-schemas/review")
      const pane = { id: "a", label: "Pane", bundle: { id: "id", flavor: "mockup", entry: "x", files: { x: "" }, widths: [1] } }
      expect(Schema.is(Html.fields.panes)([pane])).toBe(count === 1)
      expect(Schema.is(Html.fields.panes)([pane, { ...pane, id: "b" }])).toBe(count === 2)
      const { OpenApi } = await import("effect/http-api")
      const { ReviewDeskApi } = await import("@easter-review-desk/http-contract/http-contract")
      const { serializeOpenApi } = await import("@easter-review-desk/http-contract/openapi/serialize")
      const output = serializeOpenApi(OpenApi.fromApi(ReviewDeskApi))
      expect(output.trimEnd()).not.toContain("\n")
      const document: unknown = JSON.parse(output)
      expect(document).toMatchObject({ openapi: alternate.openApiVersion, info: { version: alternate.apiVersion } })
      const variants = ["paths", "/api/reviews/{reviewId}", "get", "responses", "200", "content",
        "application/json", "schema", "anyOf"]
      const panes = [...variants, "8", "properties", "panes"]
      expect(document).toHaveProperty([...panes, "minItems"], alternate.minHtmlPanes)
      expect(document).toHaveProperty([...panes, "maxItems"], alternate.maxHtmlPanes)
      const decision = ["paths", "/api/decisions/{decisionId}", "get", "responses", "200", "content",
        "application/json", "schema", "properties", "round", "properties", "panes"]
      const meta = ["paths", "/api/reviews", "post", "requestBody", "content", "multipart/form-data",
        "schema", "properties", "meta", "contentSchema", "properties"]
      const states = ["anyOf", "0", "properties", "states"]
      for (const path of [decision, [...meta, "html", ...states]]) {
        expect(document).toHaveProperty([...path, "minItems"], count)
        expect(document).toHaveProperty([...path, "maxItems"], count)
      }
      const option = [...meta, "options", "anyOf", "0", "items", "properties", "bundle", ...states]
      expect(document).toHaveProperty([...option, "minItems"], 1)
      expect(document).not.toHaveProperty([...option, "maxItems"])
      for (const pair of ["0", "1", "2"]) {
        expect(document).toHaveProperty([...variants, pair, "properties", "sides", "maxItems"], 2)
      }
    } finally {
      vi.doUnmock("@easter-review-desk/domain-schemas/config.json")
      vi.resetModules()
    }
  }))
}

for (const [minItems, maxItems] of [[1, 2], [1, 1], [2, 2]] as const) {
  it.effect(`enforces HTML panes across send, upload and read for ${String(minItems)}..${String(maxItems)}`, () => Effect.promise(async () => {
    vi.resetModules()
    vi.doMock("@easter-review-desk/domain-schemas/config.json", () => ({ default: { ...settings, minHtmlPanes: minItems, maxHtmlPanes: maxItems } }))
    try {
      const { SendHtml } = await import("@easter-review-desk/mcp-contract/send-media")
      const { ReviewSendInput } = await import("@easter-review-desk/mcp-contract/review-send")
      const { UploadMeta } = await import("@easter-review-desk/http-contract/reviews/requests")
      const { DecisionDetail } = await import("@easter-review-desk/http-contract/queries/shapes")
      const { Html, Review } = await import("@easter-review-desk/domain-schemas/review")
      const base = { title: "Test", question: "?", kind: "html", sessionId: "s", issueKey: "", page: "", tags: [] }
      const media = { flavor: "mockup", widths: [100] }
      for (const length of [0, 1, 2, 3]) {
        const states = Array.from({ length }, (_, index) => ({ label: "Pane", folder: String(index), entry: "index.html" }))
        const html = { ...media, panes: states.map((state, index) => ({ ...state, id: index === 1 ? "b" : "a" })) }
        const panes = html.panes.map(({ id, label, entry }) => ({
          id, label, bundle: { ...media, id, entry, files: { [entry]: "" } },
        }))
        const round = { ...base, n: 1, panes, options: [], markers: [] }
        const review = { ...round, id: "r", status: "waiting-user", createdAt: "", rounds: [], comments: [] }
        const allowed = length >= minItems && length <= maxItems
        expect.soft(Schema.is(SendHtml)(html), "SendHtml").toBe(allowed)
        expect.soft(Schema.is(ReviewSendInput)({ ...base, upload: "site.zip", html }), "ReviewSendInput").toBe(allowed)
        expect.soft(Schema.is(UploadMeta)({ ...base, html: { ...media, states } }), "UploadMeta").toBe(allowed)
        expect.soft(Schema.is(DecisionDetail.fields.round)(round), "DecisionDetail").toBe(allowed)
        expect.soft(Schema.is(Html)(review), "Html").toBe(allowed)
        expect.soft(Schema.is(Review)(review), "Review").toBe(allowed)
      }
      const bounds = { minItems, maxItems }
      expect(Schema.toJsonSchemaDocument(SendHtml).schema).toMatchObject({ properties: { panes: bounds } })
      const { schema } = Schema.toJsonSchemaDocument(ReviewSendInput)
      const branches: readonly unknown[] = Array.isArray(schema.anyOf) ? schema.anyOf : []
      const branch = branches.find((item) => Predicate.hasProperty(item, "properties") && Predicate.hasProperty(item.properties, "html"))
      expect(branch).toMatchObject({ properties: { html: { properties: { panes: bounds } } } })
    } finally {
      vi.doUnmock("@easter-review-desk/domain-schemas/config.json")
      vi.resetModules()
    }
  }))
}

it.effect("keeps the upload header and HTML bundle wire paths stable", () => Effect.sync(() => {
  expect(uploadHeader).toStrictEqual({ name: "x-review-desk", value: "1" })
  expect(htmlBundleRoute).toBe("/html/:reviewId/:round/*")
  expect(bundlePath("a/b?#", 1, "an entry/a%b.html")).toBe("/html/a%2Fb%3F%23/1/an%20entry/a%25b.html")
}))
