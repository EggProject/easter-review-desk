import { tempFolder } from "@easter-review-desk/test-kit/effect/temp-folder"
import { readFile } from "node:fs/promises"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { openProcess } from "../../runtime/process.ts"
import { config } from "../../../src/config.ts"
import { connect } from "../integration/http.ts"
import { body, type Rpc } from "../integration/wire.ts"

const uri = config.mcp.skillUri
const readParams = { uri }
const decodeRead = Schema.decodeUnknownSync(Schema.Struct({
  result: Schema.Struct({
    contents: Schema.Tuple([Schema.Struct({ uri: Schema.String, mimeType: Schema.String, text: Schema.String })]),
  }),
}))

async function readPlanText() {
  const page = await readFile(new URL("../../../../../docs/artifact/site-src/pages/skill.html", import.meta.url), "utf8")
  const english = /<pre><code>(---\nname: review-desk\n[\s\S]*?)<\/code><\/pre>/.exec(page)?.[1]
  if (english === undefined) throw new Error("Missing English skill block in skill.html")
  return english.replace(/&(?:\w+|#\w+);/g, (entity) => {
    if (entity === "&gt;") return ">"
    throw new Error(`Unexpected HTML entity in the English skill block: ${entity}`)
  })
}

const withSkill = (test: (request: Rpc) => Promise<void>) => Effect.scoped(Effect.gen(function* () {
  const { url, credentials } = yield* openProcess(yield* tempFolder)
  yield* Effect.promise(() => connect({ origin: url.origin, token: credentials.token }, "reader", test))
}))

it.live("discovers the exact direct-read skill address before tool calls and omits it from listings", () =>
  withSkill(async (request) => {
    const discovery = body(await request("server/discover"))
    expect(discovery).toMatchObject({ capabilities: { resources: {} } })
    expect(discovery).toHaveProperty("instructions", expect.stringContaining(uri))
    expect(body(await request("resources/list"))).toMatchObject({ resources: [] })
    expect(body(await request("resources/templates/list"))).toMatchObject({ resourceTemplates: [] })
  }))

it.live("reads Markdown with the exact UTF-8 bytes of the decoded English plan block", () =>
  withSkill(async (request) => {
    const expected = Buffer.from(await readPlanText(), "utf8")
    const { result: { contents: [resource] } } = decodeRead((await request("resources/read", readParams)).raw)
    expect(resource.uri).toBe(uri)
    expect(resource.mimeType).toBe("text/markdown")
    expect(resource.text).toMatch(/Call session_open once at the beginning of the session\. Keep session_id in\s+the session summary/)
    const actual = Buffer.from(resource.text, "utf8")
    expect(actual.byteLength, "English skill UTF-8 byte length").toBe(expected.byteLength)
    expect(actual, "English skill UTF-8 bytes").toEqual(expected)
  }))

it.live("keeps all of step 8 on picture freshness and disclosure in the question", () =>
  withSkill(async (request) => {
    const step = /^8\. .+(?:\n {3}.+)*/m
    const expected = (await readPlanText()).match(step)?.[0]
    expect(expected).toBeDefined()
    const { result: { contents: [resource] } } = decodeRead((await request("resources/read", readParams)).raw)
    expect(resource.text.match(step)?.[0]).toBe(expected)
  }))

it.live("names an unknown resource address and tells the reader to stop and report why", () =>
  withSkill(async (request) => {
    const unknownUri = uri + ".missing"
    expect((await request("resources/read", { uri: unknownUri })).raw).toMatchObject({
      error: { message: "Resource not found: " + unknownUri, data: { uri: unknownUri } },
    })
    expect(body(await request("server/discover"))).toMatchObject({
      instructions: `Before calling any tool, read ${uri} directly. If you cannot read it, tell the user why and do not call any tools.`,
    })
  }))
