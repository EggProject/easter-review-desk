import { matches, rendered } from "../../src/browser/rendered.ts"
import { suite as scenario } from "./config.ts"
import { config } from "../../src/config.ts"
import { mkdir } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"
import { ReviewSendResult } from "@easter-review-desk-mcp/contract/mcp/review-send"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/client"
import { Schema } from "effect"
import { runWireProcess } from "../../src/stdio/wire-process.ts"

export const sessionId = "worker-send"
const decodeSend = Schema.decodeUnknownSync(ReviewSendResult)
const _meta = { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} }
const entry = new URL("../../src/stdio/feature-entry.ts", import.meta.url)
const feature = new URL("../../../../apps/mcp/test/tools/review-send/feature.ts", import.meta.url)
const evidence = new URL(`../../../../docs/evidence/${scenario.evidence}/`, import.meta.url)

export async function sendReview(
  address: string, input: Readonly<Record<string, unknown>>, fixtureAddress = address,
) {
  let payload: unknown
  const { stderr } = await runWireProcess({
    command: config.stdio.runner, cwd: import.meta.dirname, args: [fileURLToPath(entry), "--server", address],
    env: {
      PATH: process.env.PATH, CLAUDE_CODE_SESSION_ID: sessionId, STDIO_PROJECT_ADDRESS: address,
      STDIO_FIXTURE_ADDRESS: fixtureAddress, STDIO_FEATURE_MODULE: feature.href,
    },
  }, async (wire) => {
    const frame = await wire("tools/call", { _meta, name: "review_send", arguments: input })
    if (!("result" in frame) || frame.result.resultType !== "complete") throw new Error(JSON.stringify(frame))
    payload = frame.result
  })
  expect(stderr).toBe("")
  const result = decodeSend(payload).structuredContent
  expect(result.url).toBe(address + "/?review=" + result.id)
  return result
}

export async function capture(page: Page, name: string) {
  const { viewport, deviceScaleFactor } = config.browser
  expect(await rendered(page, () => page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]), matches([
    viewport.width, viewport.height, deviceScaleFactor,
  ]))).toEqual([
    viewport.width, viewport.height, deviceScaleFactor,
  ])
  expect(await rendered(page, () => page.getByTestId("image-shot").evaluateAll((images) =>
    images.length > 0 && images.every((image) => image instanceof HTMLImageElement && image.naturalWidth > 0)), matches(true))).toBe(true)
  await page.evaluate(async () => { await document.fonts.ready })
  await mkdir(fileURLToPath(evidence), { recursive: true })
  await page.screenshot({ path: fileURLToPath(new URL(name, evidence)), animations: config.rendering.animations, scale: config.rendering.scale })
}
