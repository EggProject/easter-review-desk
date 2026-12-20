import { config } from "../../src/config.ts"
import { config as kit, fixtureAddress } from "@easter-review-desk-mcp/test-kit/config"
import { once } from "node:events"
import { readFile } from "node:fs/promises"
import { createServer } from "node:net"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { ToolError } from "@easter-review-desk-mcp/contract/mcp/errors"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { Schema } from "effect"
import { startHttpFixture } from "./http-fixture.ts"

const cwd = fileURLToPath(new URL(".", import.meta.url))
const feature = new URL("./fixture-feature.ts", import.meta.url).href
const launch = Schema.Struct({ command: Schema.NonEmptyString, args: Schema.Array(Schema.String) })
const decodeProject = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  mcpServers: Schema.Struct({ first: launch, second: launch }),
})))
const readProject = async () => decodeProject(await readFile(new URL("./.mcp.json", import.meta.url), "utf8")).mcpServers
const version = config.protocolVersion
const envelope = (revision: string) => ({
  [PROTOCOL_VERSION_META_KEY]: revision,
  [CLIENT_CAPABILITIES_META_KEY]: {},
})
const modern = { _meta: envelope(version) }
const tool = { ...modern, name: "fixture_identity", arguments: {} }
const decodeToolError = Schema.decodeUnknownSync(ToolError)

function fixtureEnv(address: string, fixtureAddress: URL, sessionId: string) {
  return {
    PATH: process.env.PATH,
    CLAUDE_CODE_SESSION_ID: sessionId,
    STDIO_FEATURE_MODULE: feature,
    STDIO_PROJECT_ADDRESS: address,
    STDIO_FIXTURE_ADDRESS: fixtureAddress.href,
  }
}

it("discovers and calls the injected feature in two isolated project processes with JSON-RPC-only stdout", async ({ onTestFinished }) => {
  const { first, second } = await readProject()
  await Promise.all([
    { entry: first, address: "https://desk.example.com", sessionId: "session-a", identity: "fixture-a" },
    { entry: second, address: "http://desk.example.org", sessionId: "session-b", identity: "fixture-b" },
  ].map(async ({ entry, address, sessionId, identity }) => {
    expect(entry.args.slice(-2)).toEqual(["--server", address])
    const { server, writes } = startHttpFixture(identity)
    onTestFinished(() => server.stop(true))
    const { stderr } = await runWireProcess({ ...entry, cwd, env: fixtureEnv(address, server.url, sessionId) }, async (request) => {
      expect(await request("server/discover", modern)).toMatchObject({
        result: { supportedVersions: [version], capabilities: { tools: {} } },
      })
      const listing = await request("tools/list", modern)
      expect(listing).toMatchObject({ result: { tools: [{ name: "fixture_identity", inputSchema: { type: "object" } }] } })
      expect(await request("tools/call", tool)).toMatchObject({
        result: { content: [{ type: "text", text: identity }] },
      })
    })
    expect(stderr).toBe("")
    expect(writes).toEqual([{ address, sessionId }])
  }))
})

it("rejects other revisions and returns distinct named address errors with zero application writes", async ({ onTestFinished }) => {
  const { first } = await readProject()
  const { stderr } = await runWireProcess({
    ...first,
    cwd,
    env: fixtureEnv("https://desk.example.com", new URL(`${fixtureAddress}:1`), "version-check"),
  }, async (request) => {
    for (const [method, params, requested] of [
      ["initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "wire", version: "1" } }, "2025-11-25"],
      ["server/discover", { _meta: envelope("2027-01-01") }, "2027-01-01"],
    ] as const) {
      expect(await request(method, params)).toMatchObject({ error: {
        code: -32022,
        message: `Unsupported protocol version: ${requested}`,
        data: { requested, supported: [version] },
      } })
    }
    expect(await request("server/discover", modern)).toMatchObject({
      result: { supportedVersions: [version], capabilities: { tools: {} } },
    })
    expect(await request("tools/list", modern)).toMatchObject({
      result: { tools: [{ name: "fixture_identity", inputSchema: { type: "object" } }] },
    })
  })
  expect(stderr).toContain("Unsupported protocol version: 2027-01-01")

  const { server, writes } = startHttpFixture("unused")
  onTestFinished(() => server.stop(true))
  let connectionAttempts = 0
  const closedConnection = createServer((socket) => {
    connectionAttempts += 1
    socket.destroy()
  })
  closedConnection.listen(kit.fixtures.port, kit.fixtures.host)
  await once(closedConnection, "listening")
  onTestFinished(() => { closedConnection.close() })
  const socket = closedConnection.address()
  if (socket === null || typeof socket === "string") throw new Error("Expected a loopback port")
  const unreachable = new URL(`${kit.fixtures.scheme}://${kit.fixtures.host}:${String(socket.port)}`)

  await Promise.all([
    { options: [], reason: "ServerAddressMissing: Hiányzik a szerver címe." },
    { options: ["--server"], reason: "ServerAddressMissing: Hiányzik a szerver címe." },
    { options: ["--server", ""], reason: "ServerAddressInvalid: A szerver címe érvénytelen." },
    { options: ["--server", "/relative"], reason: "ServerAddressInvalid: A szerver címe érvénytelen." },
    { options: ["--server", "file:///tmp/desk"], reason: "ServerAddressInvalid: A szerver címe érvénytelen." },
    { options: ["--server", "https:///desk.example.com"], reason: "ServerAddressInvalid: A szerver címe érvénytelen." },
    { options: ["--server", "http://desk.example.org"], reason: /^ServerUnreachable: A szerver nem érhető el\. Ok: .+/, target: unreachable },
  ].map(async ({ options, reason, target }) => {
    const args = [...first.args.slice(0, -2), ...options]
    const env = fixtureEnv(options[1] || "https://desk.example.com", target ?? server.url, "failed-session")
    await runWireProcess({ command: first.command, args, cwd, env }, async (request) => {
      expect(await request("server/discover", modern)).toMatchObject({ result: { supportedVersions: [version] } })
      const response = await request("tools/call", tool)
      if (!("result" in response)) throw new Error(JSON.stringify(response))
      const error = decodeToolError(response.result)
      expect(error.content).toHaveLength(1)
      if (typeof reason === "string") expect(error.content[0].text).toBe(reason)
      else expect(error.content[0].text).toMatch(reason)
    })
  }))
  expect(connectionAttempts).toBeGreaterThan(0)
  expect(writes).toEqual([])
})
