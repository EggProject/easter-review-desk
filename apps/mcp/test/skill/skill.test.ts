import { config } from "../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { Buffer } from "node:buffer"
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { Schema } from "effect"
import { startHttpFixture } from "../stdio/http-fixture.ts"

const uri = config.skillUri
const envelope = { _meta: { [PROTOCOL_VERSION_META_KEY]: config.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} } }
const readParams = { ...envelope, uri }
const decodeRead = Schema.decodeUnknownSync(Schema.Struct({
  result: Schema.Struct({
    contents: Schema.Tuple([Schema.Struct({ uri: Schema.String, mimeType: Schema.String, text: Schema.String })]),
  }),
}))

async function readPlanText() {
  const page = await readFile(new URL("../../../../docs/artifact/site-src/pages/skill.html", import.meta.url), "utf8")
  const english = /<pre><code>(---\nname: review-desk\n[\s\S]*?)<\/code><\/pre>/.exec(page)?.[1]
  if (english === undefined) throw new Error("Missing English skill block in skill.html")
  return english.replace(/&(?:\w+|#\w+);/g, (entity) => {
    if (entity === "&gt;") return ">"
    throw new Error(`Unexpected HTML entity in the English skill block: ${entity}`)
  })
}

async function withSkill(test: Parameters<typeof runWireProcess>[1]) {
  const { server } = startHttpFixture("unused")
  const address = server.url.href
  try {
    await runWireProcess({
      command: kit.stdio.runner,
      args: ["run", "../../dist/integration/worker/packages/test-kit/src/stdio/feature-entry.js", "--server", address],
      cwd: fileURLToPath(new URL(".", import.meta.url)),
      env: {
        PATH: process.env.PATH,
        STDIO_FEATURE_MODULE: new URL("../../dist/integration/worker/apps/mcp/src/skill/register.js", import.meta.url).href,
        STDIO_PROJECT_ADDRESS: address,
        STDIO_FIXTURE_ADDRESS: address,
      },
    }, test)
  } finally {
    await server.stop(true)
  }
}

it("discovers the exact direct-read skill address before tool calls and omits it from listings", async () => {
  await withSkill(async (request) => {
    const discovery = await request("server/discover", envelope)
    if (!("result" in discovery)) throw new Error(JSON.stringify(discovery))
    expect(discovery.result.capabilities).toMatchObject({ resources: {} })
    expect(discovery.result.instructions).toMatch(/^Before calling any tool, read skill:\/\/review-desk\/SKILL\.md directly\./)
    expect(await request("resources/list", envelope)).toMatchObject({ result: { resources: [] } })
    expect(await request("resources/templates/list", envelope)).toMatchObject({ result: { resourceTemplates: [] } })
  })
})

it("reads Markdown with the exact UTF-8 bytes of the decoded English plan block", async () => {
  const expected = Buffer.from(await readPlanText(), "utf8")
  await withSkill(async (request) => {
    const { result: { contents: [resource] } } = decodeRead(await request("resources/read", readParams))
    expect(resource.uri).toBe(uri)
    expect(resource.mimeType).toBe("text/markdown")
    const actual = Buffer.from(resource.text, "utf8")
    expect(actual.byteLength, "English skill UTF-8 byte length").toBe(expected.byteLength)
    expect(actual, "English skill UTF-8 bytes").toEqual(expected)
  })
})

it("keeps all of step 8 on picture freshness and disclosure in the question", async () => {
  const step = /^8\. .+(?:\n {3}.+)*/m
  const expected = (await readPlanText()).match(step)?.[0]
  expect(expected, "Step 8 in the English plan block").toBeDefined()
  await withSkill(async (request) => {
    const { result: { contents: [resource] } } = decodeRead(await request("resources/read", readParams))
    expect(resource.text.match(step)?.[0], "Step 8 in the served English skill").toBe(expected)
  })
})

it("names an unknown resource address and tells the reader to stop and report why", async () => {
  const unknownUri = `${uri}.missing`
  await withSkill(async (request) => {
    expect(await request("resources/read", { ...envelope, uri: unknownUri })).toMatchObject({
      error: { message: `Resource not found: ${unknownUri}`, data: { uri: unknownUri } },
    })
    expect(await request("server/discover", envelope)).toMatchObject({
      result: {
        instructions: `Before calling any tool, read ${uri} directly. If you cannot read it, tell the user why and do not call any tools.`,
      },
    })
  })
})
