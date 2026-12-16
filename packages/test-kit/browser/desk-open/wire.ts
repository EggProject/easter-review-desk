import { fileURLToPath } from "node:url"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/client"
import { expect } from "@playwright/test"
import { runWireProcess } from "../../src/stdio/wire-process.ts"
import { extension } from "../chrome-app-launch/browser.ts"
import { withRedirectFixture } from "./redirect-fixture.ts"

const repo = fileURLToPath(new URL("../../../../", import.meta.url))
const entry = fileURLToPath(new URL("../../src/stdio/feature-entry.ts", import.meta.url))
const feature = new URL("../../../../apps/mcp/test/tools/desk-open/feature.ts", import.meta.url).href
const meta = { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} }

export function callDesk(
  address: string, profile: string, executable: string, session: string, input: Record<string, unknown>,
  serverAddress = address,
) {
  return withRedirectFixture(address, async (fixtureAddress) => {
    let answer: unknown
    const { stderr } = await runWireProcess({
      command: "bun",
      args: [entry, "--server", serverAddress],
      cwd: repo,
      env: {
        ...process.env,
        CLAUDE_CODE_SESSION_ID: session,
        STDIO_FEATURE_MODULE: feature,
        STDIO_PROJECT_ADDRESS: address,
        STDIO_FIXTURE_ADDRESS: fixtureAddress,
        DESK_PROFILE: profile,
        DESK_EXTENSION_PATH: extension,
        CHROME_PATH: executable,
      },
    }, async (request) => {
      const response = await request("tools/call", { _meta: meta, name: "desk_open", arguments: input })
      if ("error" in response) {
        answer = response.error
        return
      }
      const { _meta: metadata, resultType, ...payload } = response.result
      expect(resultType).toBe("complete")
      expect(metadata).toBeDefined()
      answer = payload
    })
    expect(stderr).toBe("")
    return answer
  })
}
