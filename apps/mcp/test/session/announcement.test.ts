import { config, decodeConfig } from "../../src/config.ts"
import { config as kit } from "@easter-review-desk-mcp/test-kit/config"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it, onTestFinished as cleanup } from "@effect/vitest"
import { SessionIdentity } from "@easter-review-desk-mcp/contract/http/sessions/group"
import { runWireProcess } from "@easter-review-desk-mcp/test-kit/stdio/wire-process"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/server"
import { Schema } from "effect"
import { stdioProjectAddress } from "../stdio/project-address.ts"

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(SessionIdentity))
const entry = fileURLToPath(new URL("../../dist/integration/worker/packages/test-kit/src/stdio/feature-entry.js", import.meta.url))
const feature = new URL("../../dist/integration/worker/apps/mcp/src/session/register.js", import.meta.url).href
const modern = { _meta: { [PROTOCOL_VERSION_META_KEY]: config.protocolVersion, [CLIENT_CAPABILITIES_META_KEY]: {} } }

it.each([stdioProjectAddress, decodeConfig({ ...config, projectAddress: "http://127.0.0.2:0" }).projectAddress])(
  "announces both exact process identities before serving MCP requests for %s", async (project) => {
    const received: (typeof SessionIdentity.Type)[] = []
    const server = Bun.serve({
      hostname: kit.fixtures.host,
      port: kit.fixtures.port,
      async fetch(request) {
        expect(request.headers.get("x-stdio-project-address")).toBe(project)
        expect(request.method).toBe("POST")
        expect(new URL(request.url).pathname).toBe("/api/sessions")
        const session = decode(await request.text())
        received.push(session)
        return Response.json(session)
      },
    })
    cleanup(() => server.stop(true))
    for (const id of ["worker-22", "worker-27"]) {
      const cwd = await mkdtemp(join(tmpdir(), "review-worker-"))
      cleanup(() => rm(cwd, { recursive: true }))
      const { stderr } = await runWireProcess({
        command: kit.stdio.runner,
        args: [entry, "--server", project],
        cwd,
        env: {
          PATH: process.env.PATH,
          CLAUDE_CODE_SESSION_ID: id,
          STDIO_FEATURE_MODULE: feature,
          STDIO_PROJECT_ADDRESS: project,
          STDIO_FIXTURE_ADDRESS: server.url.href,
        },
      }, async (request) => {
        expect(await request("server/discover", modern)).toMatchObject({ result: { supportedVersions: [config.protocolVersion] } })
        expect(received.at(-1)).toStrictEqual({ id })
      })
      expect(stderr).toBe("")
    }
    expect(received).toHaveLength(2)
  })

for (const { sessionId, requests, error } of [
  { sessionId: "worker", requests: 1, error: "SessionAnnouncementRefused: HTTP 503 Session storage is unavailable." },
  { sessionId: undefined, requests: 0, error: "CLAUDE_CODE_SESSION_ID is required." },
]) {
  it(`returns the tool error ${error}`, async ({ onTestFinished }) => {
    const cwd = await mkdtemp(join(tmpdir(), "review-refusal-"))
    onTestFinished(() => rm(cwd, { recursive: true }))
    let received = 0
    const server = Bun.serve({
      hostname: kit.fixtures.host,
      port: kit.fixtures.port,
      fetch: (request) => {
        expect(request.headers.get("x-stdio-project-address")).toBe(stdioProjectAddress)
        received++
        return new Response("Session storage is unavailable.", { status: 503 })
      },
    })
    onTestFinished(() => server.stop(true))
    await runWireProcess({
      command: kit.stdio.runner,
      args: [entry, "--server", stdioProjectAddress],
      cwd,
      env: {
        PATH: process.env.PATH,
        CLAUDE_CODE_SESSION_ID: sessionId,
        STDIO_FEATURE_MODULE: feature,
        STDIO_PROJECT_ADDRESS: stdioProjectAddress,
        STDIO_FIXTURE_ADDRESS: server.url.href,
      },
    }, async (request) => {
      expect(await request("tools/call", { ...modern, name: "review_get", arguments: {} })).toMatchObject({
        result: { isError: true, content: [{ type: "text", text: error }] },
      })
    })
    expect(received).toBe(requests)
  })
}
