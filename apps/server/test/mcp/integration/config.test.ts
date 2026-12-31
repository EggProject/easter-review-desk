import { connect } from "@easter-review-desk/test-fixtures/server/mcp/integration/http"
import { join } from "node:path"
import { ReviewSendResult } from "@easter-review-desk/mcp-contract/review-send"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { paneFixture } from "./settings.ts"
import { archive } from "@easter-review-desk/test-fixtures/server/mcp/tools/review-send/samples"
import { bundleEntries } from "./bundle.ts"
import { call } from "./calls.ts"
import { start } from "./runtime.ts"
import { body } from "@easter-review-desk/test-fixtures/server/mcp/integration/wire"

const panes = [
  { id: "a", label: "Current", folder: "current", entry: "index.html" },
  { id: "b", label: "Next", folder: "next", entry: "index.html" },
]

it.live.each([1, 2])("runs the bundled HTTP server with exactly %i HTML panes", (count) =>
  Effect.scoped(Effect.gen(function* () {
    const folder = yield* tempFolder
    const upload = join(folder, "pages.zip")
    const selected = panes.slice(0, count)
    yield* Effect.promise(() => archive(upload, selected.map(({ folder, entry }) => ({
      name: `${folder}/${entry}`, bytes: new TextEncoder().encode("<!doctype html><title>Page</title>"),
    }))))
    const { taskVersion, settings } = paneFixture(count)
    const entries = yield* bundleEntries(folder, String(count))
    const source = yield* Effect.promise(() => Bun.file(entries.server).text())
    expect(source.includes("function protectedMcp(")).toBe(!settings.minify)
    const { address, settle } = yield* start(folder, 0, entries.server)
    yield* Effect.promise(() => connect(address, "configured", async (rpc) => {
      const _meta = { "io.modelcontextprotocol/serverInfo": { name: "review-desk", version: taskVersion } }
      const discovery = body(await rpc("server/discover"))
      expect(discovery).toMatchObject({ _meta })
      expect(discovery).toHaveProperty("instructions", expect.stringContaining(settings.skillUri))
      const listing = Schema.decodeUnknownSync(Schema.Struct({
        tools: Schema.Array(Schema.Struct({ name: Schema.String, inputSchema: Schema.Unknown })),
      }))(body(await rpc("tools/list")))
      const schema = listing.tools.find(({ name }) => name === "review_send")?.inputSchema
      const review = Schema.decodeUnknownSync(Schema.Struct({
        anyOf: Schema.Array(Schema.Struct({ properties: Schema.Struct({ review: Schema.optionalKey(Schema.Unknown) }) })),
      }))(schema).anyOf.find((branch) => branch.properties.review !== undefined)
      const branches = Schema.decodeUnknownSync(Schema.Struct({ anyOf: Schema.Array(Schema.Unknown) }))(review?.properties.review)
      const html = branches.anyOf.find((branch) => Schema.is(Schema.Struct({
        properties: Schema.Struct({ html: Schema.Struct({}) }),
      }))(branch))
      expect(html).toHaveProperty("properties.html.properties.panes.minItems", count)
      expect(html).toHaveProperty("properties.html.properties.panes.maxItems", count)
      expect(body(await rpc("resources/read", { uri: settings.skillUri }))).toMatchObject({
        contents: [{ uri: settings.skillUri, mimeType: "text/markdown" }],
      })
      const send = (size: number) => call(rpc, "review_send", {
        kind: "html", title: "Pages", question: "OK?", upload,
        html: { flavor: "prototype", widths: [320], panes: panes.slice(0, size).reverse() },
      })
      const rejected = body(await send(3 - count))
      expect(rejected).toMatchObject({ isError: true })
      expect(rejected).toHaveProperty("content.0.text", expect.stringContaining("panes"))
      const saved = Schema.decodeUnknownSync(ReviewSendResult)(body(await settle(send(count))))
      const follow = body(await call(rpc, "review_follow", { review_id: saved.structuredContent.id }))
      const { taskId } = Schema.decodeUnknownSync(Schema.Struct({ taskId: Schema.NonEmptyString }))(follow)
      expect(body(await rpc("tasks/get", { taskId }))).toMatchObject({ _meta, taskId, status: "working" })
      expect(body(await rpc("tasks/cancel", { taskId }))).toMatchObject({ _meta, resultType: "complete" })
    }))
  })))
